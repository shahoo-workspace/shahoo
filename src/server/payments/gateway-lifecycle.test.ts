import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { before } from "node:test";
import { eq } from "drizzle-orm";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import { ensureSeed } from "../db/seed.ts";
import { customers, orders, paymentAttempts, payments, smsOutbox } from "../db/schema.ts";
import { deliverSmsOutbox } from "../notify/sms-outbox.ts";
import { mockSmsProvider } from "../sms/providers.ts";
import {
  handleGatewayCallback,
  initiateGatewayPaymentForCustomer,
  reconcileGatewayAttempts,
} from "./gateway-lifecycle.ts";
import { resolveGateway } from "./gateways/index.ts";
import { sandboxSignature } from "./gateways/sandbox.ts";
import { GatewayOutcomeUnknown, type PaymentGateway } from "./gateways/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SECRET = "synthetic-sandbox-secret-for-tests-only-0001";
let db: Awaited<ReturnType<typeof getDb>>;
let sequence = 0;

before(async () => {
  const pg = await getPglite();
  for (const name of readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  }
  db = await getDb();
  await ensureSeed();
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "http://localhost:8080",
    PAYMENT_PROVIDER: "sandbox",
    PAYMENT_SANDBOX_SECRET: SECRET,
    SMS_MODE: "sandbox",
    SMS_PROVIDER: "mock",
    ALLOW_MOCK_SMS: "1",
    SMS_ORDER_NOTIFICATIONS: "1",
    SMS_TEMPLATE_ORDER_PAID: "paid-template",
  });
});

async function order(totalIrr = 250_000) {
  sequence += 1;
  const customerId = `gw-customer-${sequence}`;
  const orderId = `gw-order-${sequence}`;
  await db.insert(customers).values({
    id: customerId,
    fullName: "Synthetic gateway customer",
    mobile: `0912000${String(sequence).padStart(4, "0")}`,
  });
  await db.insert(orders).values({
    id: orderId,
    publicCode: `SH-20261205-G${String(sequence).padStart(3, "0")}`,
    customerId,
    status: "awaiting_payment",
    fullName: "Synthetic",
    mobile: "09121234567",
    province: "Test",
    city: "Test",
    addressLine: "Synthetic",
    subtotalIrr: totalIrr,
    totalIrr,
    buyerKey: `gw-buyer-${sequence}`,
    paymentStatus: "unpaid",
    stockState: "held",
    stockHoldUntil: new Date(Date.now() + 30 * 60_000),
  });
  return {
    customerId,
    orderId,
    key: `22222222-2222-4222-8222-${String(sequence).padStart(12, "0")}`,
  };
}

function callbackRequest(query: Record<string, string>) {
  return new Request(
    `http://localhost:8080/api/payment/gateway/sandbox/callback?${new URLSearchParams(query)}`,
  );
}

test("sandbox: initiate -> staff-signed success callback -> order paid once, SMS queued and delivered", async () => {
  const gateway = resolveGateway()!;
  const fixture = await order();
  const started = await initiateGatewayPaymentForCustomer(
    db,
    gateway,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  assert.match(started.redirectUrl, /^\/payment\/sandbox\/sbx-/);
  const again = await initiateGatewayPaymentForCustomer(
    db,
    gateway,
    fixture.customerId,
    fixture.orderId,
    crypto.randomUUID(),
  );
  assert.equal(again.attemptId, started.attemptId, "a second browser key resumes the same attempt");

  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  const code = attempt.providerPaymentCode!;
  const forged = await handleGatewayCallback(
    callbackRequest({ code, status: "success", sig: "0".repeat(64) }),
    "sandbox",
    async () => db,
  );
  assert.equal(forged.status, 303);
  const [afterForged] = await db.select().from(orders).where(eq(orders.id, fixture.orderId));
  assert.equal(afterForged.paymentStatus, "unpaid", "a forged signature never pays");

  // Reset the unknown state a forged callback leaves, as staff would after review.
  await db
    .update(paymentAttempts)
    .set({ state: "redirect_pending", reconciliationRequired: false, settlementError: null })
    .where(eq(paymentAttempts.id, attempt.id));
  const sig = sandboxSignature(SECRET, code, 250_000, "success");
  const response = await handleGatewayCallback(
    callbackRequest({ code, status: "success", sig }),
    "sandbox",
    async () => db,
  );
  assert.equal(response.status, 303);
  assert.match(response.headers.get("location") ?? "", /^\/order\/SH-/);
  const replay = await handleGatewayCallback(
    callbackRequest({ code, status: "success", sig }),
    "sandbox",
    async () => db,
  );
  assert.equal(replay.status, 303);

  const [paid] = await db.select().from(orders).where(eq(orders.id, fixture.orderId));
  assert.deepEqual(
    [paid.status, paid.paymentStatus, paid.stockState],
    ["paid", "verified", "captured"],
  );
  const ledger = await db.select().from(payments).where(eq(payments.orderId, fixture.orderId));
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].provider, "sandbox");
  const [settled] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, attempt.id));
  assert.equal(settled.state, "settled");

  const queued = await db.select().from(smsOutbox).where(eq(smsOutbox.orderId, fixture.orderId));
  assert.equal(queued.length, 1);
  assert.equal(queued[0].eventKey, "order.paid");
  const summary = await deliverSmsOutbox(db, { provider: mockSmsProvider() });
  assert.ok(summary.sent >= 1);
  const [delivered] = await db.select().from(smsOutbox).where(eq(smsOutbox.id, queued[0].id));
  assert.equal(delivered.state, "sent");
});

test("declined payment closes the attempt as failed and lets the customer start again", async () => {
  const gateway = resolveGateway()!;
  const fixture = await order(120_000);
  const started = await initiateGatewayPaymentForCustomer(
    db,
    gateway,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  const code = attempt.providerPaymentCode!;
  await handleGatewayCallback(
    callbackRequest({
      code,
      status: "failed",
      sig: sandboxSignature(SECRET, code, 120_000, "failed"),
    }),
    "sandbox",
    async () => db,
  );
  const [failed] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, attempt.id));
  assert.deepEqual([failed.state, failed.reconciliationRequired], ["failed", false]);
  const retry = await initiateGatewayPaymentForCustomer(
    db,
    gateway,
    fixture.customerId,
    fixture.orderId,
    crypto.randomUUID(),
  );
  assert.notEqual(retry.attemptId, started.attemptId);
});

test("ambiguous intent creation remains unknown and blocks a replacement charge", async () => {
  const fixture = await order();
  const broken: PaymentGateway = {
    ...resolveGateway()!,
    async createIntent() {
      throw new GatewayOutcomeUnknown("gateway_network_unknown");
    },
  };
  await assert.rejects(
    initiateGatewayPaymentForCustomer(db, broken, fixture.customerId, fixture.orderId, fixture.key),
    /payment_gateway_unavailable/,
  );
  const rows = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.orderId, fixture.orderId));
  assert.deepEqual(
    rows.map((row) => [row.state, row.reconciliationRequired]),
    [["provider_outcome_unknown", true]],
  );
});

test("unknown verification stays recoverable and is never marked failed", async () => {
  const fixture = await order();
  const gateway = resolveGateway()!;
  const started = await initiateGatewayPaymentForCustomer(
    db,
    gateway,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  const flaky: PaymentGateway = {
    ...gateway,
    async verify() {
      throw new GatewayOutcomeUnknown("gateway_network_unknown");
    },
  };
  const { verifyAndSettleGatewayAttempt } = await import("./gateway-lifecycle.ts");
  assert.equal(await verifyAndSettleGatewayAttempt(db, flaky, attempt, "success:abc"), "unknown");
  const [after] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attempt.id));
  assert.deepEqual([after.state, after.reconciliationRequired], ["provider_outcome_unknown", true]);
});

test("worker closes abandoned sandbox redirects after the hold and grace period", async () => {
  const fixture = await order();
  const started = await initiateGatewayPaymentForCustomer(
    db,
    resolveGateway()!,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  await db
    .update(paymentAttempts)
    .set({
      expiresAt: new Date(Date.now() - 60 * 60_000),
      updatedAt: new Date(Date.now() - 60 * 60_000),
    })
    .where(eq(paymentAttempts.id, started.attemptId));
  const summary = await reconcileGatewayAttempts(db);
  assert.ok(summary.expired >= 1);
  const [after] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  assert.equal(after.state, "expired");
});

test("T22: worker closes a sandbox attempt stuck in provider_outcome_unknown only after hold and grace", async () => {
  const fixture = await order();
  const started = await initiateGatewayPaymentForCustomer(
    db,
    resolveGateway()!,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  const old = new Date(Date.now() - 5 * 60_000);
  await db
    .update(paymentAttempts)
    .set({
      state: "provider_outcome_unknown",
      reconciliationRequired: true,
      settlementError: "sandbox_signature_invalid",
      expiresAt: new Date(Date.now() + 60_000),
      updatedAt: old,
    })
    .where(eq(paymentAttempts.id, started.attemptId));
  await reconcileGatewayAttempts(db);
  const [early] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  assert.equal(
    early.state,
    "provider_outcome_unknown",
    "a live hold must stay open for a genuine approval",
  );
  await db
    .update(paymentAttempts)
    .set({
      expiresAt: new Date(Date.now() - 60 * 60_000),
      updatedAt: new Date(Date.now() - 60 * 60_000),
    })
    .where(eq(paymentAttempts.id, started.attemptId));
  await reconcileGatewayAttempts(db);
  const [closed] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  assert.deepEqual(
    [closed.state, closed.reconciliationRequired, closed.settlementError],
    ["expired", false, "sandbox_outcome_unknown_closed"],
  );
});

test("callback rejects an oversized streamed body without opening the database", async () => {
  let pulls = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls++;
      controller.enqueue(new Uint8Array(8192));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://localhost:8080/api/payment/gateway/sandbox/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    duplex: "half",
  } as RequestInit);
  const response = await handleGatewayCallback(request, "sandbox", async () => {
    throw new Error("must not open database");
  });
  assert.equal(response.status, 400);
  assert.equal(cancelled, true);
  assert.ok(pulls <= 4, "stop reading as soon as the byte limit is crossed");
});

test("worker recovers a stale settlement without verifying or capturing twice", async () => {
  const fixture = await order();
  const started = await initiateGatewayPaymentForCustomer(
    db,
    resolveGateway()!,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  await db
    .update(paymentAttempts)
    .set({
      state: "settling",
      providerReferenceId: `synthetic-ref-${sequence}`,
      verifiedAmountIrr: 250_000,
      verifiedAt: new Date(),
      updatedAt: new Date(Date.now() - 10 * 60_000),
    })
    .where(eq(paymentAttempts.id, started.attemptId));
  await reconcileGatewayAttempts(db);
  await reconcileGatewayAttempts(db);
  const [after] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, started.attemptId));
  assert.equal(after.state, "settled");
  const captured = await db.select().from(payments).where(eq(payments.orderId, fixture.orderId));
  assert.equal(captured.length, 1);
});

test("worker preserves an active settlement lease and parks interrupted initiation as unknown", async () => {
  for (const state of ["settling", "initiated"] as const) {
    const fixture = await order();
    const started = await initiateGatewayPaymentForCustomer(
      db,
      resolveGateway()!,
      fixture.customerId,
      fixture.orderId,
      fixture.key,
    );
    await db
      .update(paymentAttempts)
      .set({
        state,
        providerPaymentCode: state === "initiated" ? null : `sbx-${sequence}`,
        updatedAt: new Date(Date.now() - (state === "initiated" ? 10 : 2) * 60_000),
      })
      .where(eq(paymentAttempts.id, started.attemptId));
    await reconcileGatewayAttempts(db);
    const [after] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, started.attemptId));
    assert.equal(after.state, state === "initiated" ? "provider_outcome_unknown" : "settling");
    if (state === "initiated") assert.equal(after.reconciliationRequired, true);
  }
});

test("malformed accepted SMS is unknown and never automatically sent again", async () => {
  await deliverSmsOutbox(db, { provider: mockSmsProvider() });
  const { kavenegarProvider } = await import("../sms/providers.ts");
  let sends = 0;
  const provider = kavenegarProvider("synthetic-key", "", null, async () => {
    sends++;
    return new Response("not JSON", { status: 200 });
  });
  await db.insert(smsOutbox).values({
    id: "sms-malformed",
    dedupeKey: "malformed",
    eventKey: "order.paid",
    recipient: "09121234567",
    params: [["Order", "synthetic"]],
  });
  const first = await deliverSmsOutbox(db, { provider });
  assert.ok(first.unknown >= 1);
  await deliverSmsOutbox(db, { provider });
  assert.equal(sends, 1);
  const [row] = await db.select().from(smsOutbox).where(eq(smsOutbox.id, "sms-malformed"));
  assert.equal(row.state, "unknown");
});

test("worker deadline prevents beginning another provider operation", async () => {
  const fixture = await order();
  const started = await initiateGatewayPaymentForCustomer(
    db,
    resolveGateway()!,
    fixture.customerId,
    fixture.orderId,
    fixture.key,
  );
  await db
    .update(paymentAttempts)
    .set({ updatedAt: new Date(0), expiresAt: new Date(0) })
    .where(eq(paymentAttempts.id, started.attemptId));
  const summary = await reconcileGatewayAttempts(db, Date.now(), Date.now());
  assert.equal(summary.checked, 0);
  let sends = 0;
  const sms = await deliverSmsOutbox(db, {
    deadline: Date.now(),
    provider: {
      ...mockSmsProvider(),
      async sendTemplate() {
        sends++;
        throw new Error("must not send");
      },
    },
  });
  assert.equal(sms.claimed, 0);
  assert.equal(sends, 0);
});
