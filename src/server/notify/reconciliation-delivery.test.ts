import assert from "node:assert/strict";
import { createServer, type Server, type RequestListener } from "node:http";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { afterEach, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema.ts";
import { recordPaymentReconciliationAlerts } from "../payments/reconciliation.ts";
import { deliverReconciliationAlerts } from "./reconciliation-delivery.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const migrations = readdirSync(join(root, "migrations"))
  .filter((n) => n.endsWith(".sql"))
  .sort();
const key = "synthetic-ops-alert-key-only-for-tests";
const env = {
  NODE_ENV: "production",
  SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "1",
  SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://ops.example.test/receive",
  SHAHOO_OPS_ALERT_WEBHOOK_KEY: key,
};
let pg: PGlite, db: ReturnType<typeof drizzle<typeof schema>>;
beforeEach(async () => {
  // Literal in-memory database; never open a configured external database.
  pg = new PGlite();
  await pg.waitReady;
  for (const file of migrations)
    await pg.exec(readFileSync(join(root, "migrations", file), "utf8"));
  db = drizzle(pg, { schema });
});
afterEach(async () => {
  await pg.close();
});
async function fixture(now: number, aged = false) {
  await db.insert(schema.orders).values({
    id: "alert-order",
    publicCode: "SH-20261204-OPS1",
    status: "awaiting_payment",
    fullName: "Synthetic private name",
    mobile: "09120000993",
    province: "Test",
    city: "Test",
    addressLine: "Test",
    subtotalIrr: 1000,
    totalIrr: 1000,
    paymentStatus: "unpaid",
    stockState: "held",
  });
  await db.insert(schema.paymentAttempts).values({
    id: "patt-alert-test",
    orderId: "alert-order",
    provider: "payping",
    amountIrr: 1000,
    providerAmountToman: 100,
    idempotencyKey: "synthetic-private-idempotency",
    state: "provider_outcome_unknown",
    reconciliationRequired: true,
    providerPaymentCode: "synthetic-private-provider-code",
    settlementError: "synthetic-private-exception",
    createdAt: new Date(now - (aged ? 31 * 60000 : 1000)),
  });
  assert.equal(await recordPaymentReconciliationAlerts(db, now), aged ? 2 : 1);
}
async function listener(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    server,
    env: {
      ...env,
      NODE_ENV: "test",
      SHAHOO_OPS_ALERT_TEST_LOCAL: "1",
      SHAHOO_OPS_ALERT_WEBHOOK_URL: `http://127.0.0.1:${address.port}/receive`,
    },
  };
}
async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

test(
  "disabled transport touches no database or network, including before migration0022",
  { timeout: 30000 },
  async () => {
    const out = await deliverReconciliationAlerts(null as unknown as typeof db, { env: {} });
    assert.equal(out.enabled, false);
    assert.equal(out.queued, 0);
  },
);
test(
  "signed loopback delivery is acknowledged once; customer/internal notices and private fields are untouched",
  { timeout: 30000 },
  async () => {
    const now = Date.now();
    await fixture(now);
    await db.insert(schema.notifications).values({
      id: "existing-internal-notice",
      channel: "internal",
      recipient: "synthetic-customer",
      body: "Existing customer notice",
      status: "stored",
    });
    let calls = 0,
      failure: unknown;
    const receiver = await listener(async (req, res) => {
      try {
        calls++;
        assert.equal(req.method, "POST");
        assert.equal(req.url, "/receive");
        let body = "";
        for await (const chunk of req) body += String(chunk);
        const signature = `v1=${createHmac("sha256", key).update(`${req.headers["x-shahoo-timestamp"]}.${body}`).digest("hex")}`;
        assert.equal(req.headers["x-shahoo-signature"], signature);
        const payload = JSON.parse(body);
        assert.equal(payload.id, req.headers["x-shahoo-event-id"]);
        assert.deepEqual(
          Object.keys(payload).sort(),
          ["version", "event", "id", "stage", "attemptId", "occurredAt"].sort(),
        );
        assert.equal(body.includes("synthetic-private"), false);
        assert.equal(body.includes("09120000993"), false);
        res.writeHead(204).end();
      } catch (error) {
        failure = error;
        res.writeHead(400).end();
      }
    });
    try {
      const out = await deliverReconciliationAlerts(db, { env: receiver.env, now: () => now });
      assert.equal(out.acknowledged, 1);
      assert.equal(
        (await deliverReconciliationAlerts(db, { env: receiver.env, now: () => now })).queued,
        0,
      );
      assert.equal(calls, 1);
      assert.equal(failure, undefined);
      const [existing] = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.id, "existing-internal-notice"));
      assert.equal(existing.status, "stored");
      assert.equal(existing.body, "Existing customer notice");
      const [delivery] = await db.select().from(schema.notificationDeliveries);
      assert.equal(delivery.state, "delivered");
      assert.equal(delivery.attemptCount, 1);
    } finally {
      await close(receiver.server);
    }
  },
);
test(
  "lost acknowledgement retries the same event/body after backoff and receiver deduplicates",
  { timeout: 30000 },
  async () => {
    let now = Date.now();
    await fixture(now);
    const accepted = new Map<string, string>();
    let calls = 0;
    const receiver = await listener(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += String(chunk);
      calls++;
      const id = String(req.headers["x-shahoo-event-id"]);
      if (accepted.has(id)) assert.equal(accepted.get(id), body);
      else accepted.set(id, body);
      if (calls === 1) req.socket.destroy();
      else res.writeHead(204).end();
    });
    try {
      assert.equal(
        (await deliverReconciliationAlerts(db, { env: receiver.env, now: () => now })).retry,
        1,
      );
      assert.equal(
        (await deliverReconciliationAlerts(db, { env: receiver.env, now: () => now })).acknowledged,
        0,
      );
      assert.equal(calls, 1);
      now += 300001;
      assert.equal(
        (await deliverReconciliationAlerts(db, { env: receiver.env, now: () => now })).acknowledged,
        1,
      );
      assert.equal(calls, 2);
      assert.equal(accepted.size, 1);
    } finally {
      await close(receiver.server);
    }
  },
);
test(
  "retry cap/backoff retain a dead letter without logging private response or key",
  { timeout: 30000 },
  async () => {
    let now = Date.now();
    await fixture(now);
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls++;
      return new Response("synthetic-private-response", { status: 500 });
    };
    for (let attempt = 1; attempt <= 5; attempt++) {
      const out = await deliverReconciliationAlerts(db, { env, fetcher, now: () => now });
      assert.equal(out[attempt === 5 ? "dead" : "retry"], 1);
      const [row] = await db.select().from(schema.notificationDeliveries);
      assert.equal(row.attemptCount, attempt);
      now = new Date(row.nextAttemptAt).getTime() + 1;
    }
    await deliverReconciliationAlerts(db, { env, fetcher, now: () => now });
    assert.equal(calls, 5);
    // Model interruption of the final attempt: lease recovery must not send a sixth request.
    await db.update(schema.notificationDeliveries).set({
      state: "sending",
      leaseToken: "synthetic-final-lease",
      leaseUntil: new Date(now - 1),
    });
    assert.equal((await deliverReconciliationAlerts(db, { env, fetcher, now: () => now })).dead, 1);
    assert.equal(calls, 5);
    const deadSignals = await db
      .select()
      .from(schema.opsDiagnostics)
      .where(eq(schema.opsDiagnostics.kind, "payment.alert_delivery"));
    assert.equal(deadSignals.length, 1);
    const evidence = JSON.stringify({
      deliveries: await db.select().from(schema.notificationDeliveries),
      notices: await db.select().from(schema.notifications),
      audits: await db.select().from(schema.auditLogs),
    });
    assert.equal(evidence.includes(key), false);
    assert.equal(evidence.includes("synthetic-private"), false);
  },
);
test(
  "expired lease can be reclaimed and stale completion cannot overwrite the new acknowledgement",
  { timeout: 30000 },
  async () => {
    let now = Date.now();
    await fixture(now);
    let release!: (response: Response) => void, started!: () => void;
    const waiting = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = deliverReconciliationAlerts(db, {
      env,
      now: () => now,
      fetcher: async () => {
        started();
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      },
    });
    await waiting;
    now += 16000;
    const second = await deliverReconciliationAlerts(db, {
      env,
      now: () => now,
      fetcher: async () => new Response(null, { status: 204 }),
    });
    assert.equal(second.acknowledged, 1);
    release(new Response(null, { status: 204 }));
    assert.equal((await first).acknowledged, 0);
    const [row] = await db.select().from(schema.notificationDeliveries);
    assert.equal(row.state, "delivered");
    assert.equal(row.attemptCount, 2);
    assert.equal(row.leaseToken, null);
  },
);
test(
  "resolved cases cancel pending delivery while new/aged unresolved events retain distinct identities",
  { timeout: 30000 },
  async () => {
    let now = Date.now();
    await fixture(now, true);
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls++;
      return new Response(null, { status: 500 });
    };
    assert.equal(
      (await deliverReconciliationAlerts(db, { env, fetcher, now: () => now })).retry,
      2,
    );
    assert.equal(calls, 2);
    await db
      .update(schema.paymentAttempts)
      .set({ state: "settled", reconciliationRequired: false })
      .where(eq(schema.paymentAttempts.id, "patt-alert-test"));
    now += 300001;
    assert.equal(
      (await deliverReconciliationAlerts(db, { env, fetcher, now: () => now })).cancelled,
      2,
    );
    assert.equal(calls, 2);
    assert.equal((await db.select().from(schema.opsDiagnostics)).length, 2);
    assert.equal((await db.select().from(schema.notificationDeliveries)).length, 2);
  },
);
test(
  "migration constraints reject invalid delivery state, lease, retry count and duplicate diagnostic",
  { timeout: 30000 },
  async () => {
    const now = Date.now();
    await fixture(now);
    await deliverReconciliationAlerts(db, {
      env,
      now: () => now,
      fetcher: async () => new Response(null, { status: 204 }),
    });
    const [row] = await db.select().from(schema.notificationDeliveries);
    for (const patch of [
      { state: "invalid" },
      { state: "sending" },
      { attemptCount: 6 },
      { leaseToken: "invalid-orphan" },
    ]) {
      await assert.rejects(() =>
        db
          .update(schema.notificationDeliveries)
          .set(patch)
          .where(eq(schema.notificationDeliveries.notificationId, row.notificationId)),
      );
    }
    await db.insert(schema.notifications).values({
      id: "another-notification",
      channel: "ops_webhook",
      recipient: "ops-webhook",
      body: "Synthetic",
    });
    await assert.rejects(() =>
      db
        .insert(schema.notificationDeliveries)
        .values({ notificationId: "another-notification", diagnosticId: row.diagnosticId }),
    );
  },
);

test(
  "additive migration preserves existing notices and disabled transport needs no delivery table",
  { timeout: 30000 },
  async () => {
    // This fresh in-memory fixture's empty new table is removed to model the pre-upgrade schema.
    await pg.exec("DROP TABLE notification_deliveries");
    await db.insert(schema.notifications).values({
      id: "legacy-notice",
      channel: "internal",
      recipient: "synthetic",
      body: "Preserved legacy notice",
      status: "stored",
    });
    assert.equal(
      (await deliverReconciliationAlerts(db, { env: { SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "0" } }))
        .enabled,
      false,
    );
    const migration = readFileSync(
      join(root, "migrations/0022_operational_notification_delivery.sql"),
      "utf8",
    );
    await pg.exec(migration);
    await pg.exec(migration);
    const [notice] = await db.select().from(schema.notifications);
    assert.equal(notice.id, "legacy-notice");
    assert.equal(notice.body, "Preserved legacy notice");
    assert.equal(notice.status, "stored");
    assert.equal((await db.select().from(schema.notificationDeliveries)).length, 0);
  },
);

test(
  "one maintenance run sends at most five events while preserving the remaining pending work",
  { timeout: 30000 },
  async () => {
    const now = Date.now();
    await fixture(now);
    for (let n = 1; n <= 6; n++) {
      await db.insert(schema.orders).values({
        id: `bounded-order-${n}`,
        publicCode: `BO-${n}`,
        status: "awaiting_payment",
        fullName: "Synthetic",
        mobile: "09120000993",
        province: "Test",
        city: "Test",
        addressLine: "Test",
        subtotalIrr: 1000,
        totalIrr: 1000,
        paymentStatus: "unpaid",
        stockState: "held",
      });
      await db.insert(schema.paymentAttempts).values({
        id: `bounded-attempt-${n}`,
        orderId: `bounded-order-${n}`,
        provider: "payping",
        amountIrr: 1000,
        providerAmountToman: 100,
        idempotencyKey: `bounded-key-${n}`,
        state: "provider_outcome_unknown",
        reconciliationRequired: true,
        createdAt: new Date(now - 1000),
      });
    }
    await recordPaymentReconciliationAlerts(db, now);
    const calls: string[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      calls.push(JSON.parse(String(init?.body)).id);
      return new Response(null, { status: 204 });
    };
    const first = await deliverReconciliationAlerts(db, { env, fetcher, now: () => now });
    assert.equal(first.queued, 7);
    assert.equal(first.acknowledged, 5);
    assert.equal(calls.length, 5);
    const second = await deliverReconciliationAlerts(db, { env, fetcher, now: () => now });
    assert.equal(second.acknowledged, 2);
    assert.equal(calls.length, 7);
    assert.equal(new Set(calls).size, 7);
  },
);
test(
  "an unrelated customer/internal notice linked to the outbox cannot be dispatched or changed",
  { timeout: 30000 },
  async () => {
    const now = Date.now();
    await fixture(now);
    await db.insert(schema.notifications).values({
      id: "unrelated-notice",
      channel: "internal",
      recipient: "synthetic-customer",
      body: "Unrelated private notice",
      status: "stored",
    });
    await db.insert(schema.notificationDeliveries).values({
      notificationId: "unrelated-notice",
      diagnosticId: "pay-recon:new:patt-alert-test",
    });
    let calls = 0;
    await deliverReconciliationAlerts(db, {
      env,
      now: () => now,
      fetcher: async () => {
        calls++;
        return new Response(null, { status: 204 });
      },
    });
    assert.equal(calls, 0);
    const [notice] = await db.select().from(schema.notifications);
    assert.equal(notice.body, "Unrelated private notice");
    assert.equal(notice.status, "stored");
  },
);
