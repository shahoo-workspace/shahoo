import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { requestHandler } from "@tanstack/react-start/server";
import { Route } from "../../routes/api.payment.payping.callback.ts";
import { loadOrder } from "../commerce/orders.ts";
import { hashSessionToken } from "../auth/crypto.ts";
import { CUSTOMER_COOKIE } from "../auth/cookies.ts";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { before } from "node:test";
import { eq } from "drizzle-orm";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import { ensureSeed } from "../db/seed.ts";
import {
  customerSessions,
  customers,
  auditLogs,
  orders,
  paymentAttempts,
  payments,
  paymentLogs,
} from "../db/schema.ts";
import {
  handlePayPingCallback,
  retryPayPingVerificationAttempt,
  initiatePayPingPaymentForCustomer,
} from "./payping-lifecycle.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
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
  process.env.NODE_ENV = "production";
  process.env.PAYMENT_PROVIDER = "payping";
  process.env.PAYPING_LIVE = "1";
  process.env.PAYPING_API_KEY = "test-key";
  process.env.PAYPING_RETURN_URL = "https://shop.example/api/payment/payping/callback";
});

async function attempt(state: "redirect_pending" | "provider_outcome_unknown", suffix: string) {
  sequence += 1;
  const orderId = `lifecycle-order-${sequence}`;
  const attemptId = `lifecycle-attempt-${sequence}`;
  const clientRefId = `11111111-1111-4111-8111-${String(sequence).padStart(12, "0")}`;
  await db.insert(orders).values({
    id: orderId,
    publicCode: `LC-${sequence}`,
    customerId: null,
    status: "awaiting_payment",
    fullName: "Lifecycle Test",
    mobile: "09120000000",
    province: "Test",
    city: "Test",
    addressLine: "Test",
    subtotalIrr: 1000,
    totalIrr: 1000,
    buyerKey: `buyer-${sequence}`,
    paymentStatus: "unpaid",
    stockState: "held",
  });
  await db.insert(paymentAttempts).values({
    id: attemptId,
    orderId,
    provider: "payping",
    amountIrr: 1000,
    providerAmountToman: 100,
    currency: "IRR",
    idempotencyKey: clientRefId,
    providerPaymentCode: `code-${suffix}`,
    providerRequestRef: clientRefId,
    state,
    expiresAt: new Date(Date.now() + 60_000),
  });
  return { attemptId, orderId, clientRefId, paymentCode: `code-${suffix}` };
}

function callback(input: { clientRefId: string; paymentCode: string; paymentRefId: number }) {
  return new Request("https://shop.example/api/payment/payping/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: 1, amount: 100, ...input }),
  });
}

function providerFormCallback(input: {
  clientRefId: string;
  paymentCode: string;
  paymentRefId: number;
}) {
  return new Request("https://shop.example/api/payment/payping/callback", {
    method: "POST",
    body: new URLSearchParams({
      status: "1",
      errorCode: "",
      data: JSON.stringify({ ...input, amount: 100, gatewayAmount: 120 }),
    }),
  });
}

function failedCallback(input: {
  clientRefId: string;
  paymentCode: string;
  errorCode: string;
  amount?: number;
}) {
  return new Request("https://shop.example/api/payment/payping/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: 0, ...input }),
  });
}

test("status=0 records an unverified failure report without terminal failure", async () => {
  const fixture = await attempt("redirect_pending", "callback-failed");
  const response = await handlePayPingCallback(
    failedCallback({
      clientRefId: fixture.clientRefId,
      paymentCode: fixture.paymentCode,
      errorCode: "payment_cancelled",
    }),
  );
  assert.equal(response.status, 202);
  const [row] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, fixture.attemptId));
  assert.equal(row.state, "provider_outcome_unknown");
  assert.equal(row.reconciliationRequired, true);
  assert.equal(row.settlementError, "payping_callback_failure_unverified:payment_cancelled");
  const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, fixture.attemptId));
  assert.equal(
    audits.filter((entry) => entry.action === "payment.callback_failure_unverified").length,
    1,
  );

  const replay = await handlePayPingCallback(
    failedCallback({
      clientRefId: fixture.clientRefId,
      paymentCode: fixture.paymentCode,
      errorCode: "payment_cancelled",
    }),
  );
  assert.equal(replay.status, 202);
  const replayAudits = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.entityId, fixture.attemptId));
  assert.equal(
    replayAudits.filter((entry) => entry.action === "payment.callback_failure_unverified").length,
    2,
  );
});

test("verification 5xx becomes a persisted unknown outcome and repeated callback remains recoverable", async () => {
  const fixture = await attempt("redirect_pending", "unknown");
  const old = globalThis.fetch;
  globalThis.fetch = (async () => new Response("upstream", { status: 502 })) as typeof fetch;
  try {
    const first = await handlePayPingCallback(
      callback({
        clientRefId: fixture.clientRefId,
        paymentCode: fixture.paymentCode,
        paymentRefId: 77,
      }),
    );
    assert.equal(first.status, 202);
    const [row] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(row.state, "provider_outcome_unknown");
    assert.equal(row.verificationPaymentRefId, 77);
    assert.equal(row.reconciliationRequired, true);
    const replay = await handlePayPingCallback(
      callback({
        clientRefId: fixture.clientRefId,
        paymentCode: fixture.paymentCode,
        paymentRefId: 77,
      }),
    );
    assert.equal(replay.status, 202);
  } finally {
    globalThis.fetch = old;
  }
});

test("ambiguous HTTP 400 verification response remains recoverable, not failed", async () => {
  const fixture = await attempt("redirect_pending", "rejected");
  const old = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "rejected" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const response = await handlePayPingCallback(
      callback({
        clientRefId: fixture.clientRefId,
        paymentCode: fixture.paymentCode,
        paymentRefId: 88,
      }),
    );
    assert.equal(response.status, 202);
    const [row] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(row.state, "provider_outcome_unknown");
    assert.equal(row.reconciliationRequired, true);
    assert.equal(row.verificationPaymentRefId, 88);
    assert.equal(row.providerReferenceId, null);
  } finally {
    globalThis.fetch = old;
  }
});

test("verification authorization/configuration HTTP errors do not mark a potentially paid attempt failed", async () => {
  const fixture = await attempt("redirect_pending", "auth-error");
  const old = globalThis.fetch;
  globalThis.fetch = (async () => new Response("unauthorized", { status: 401 })) as typeof fetch;
  try {
    const response = await handlePayPingCallback(
      callback({
        clientRefId: fixture.clientRefId,
        paymentCode: fixture.paymentCode,
        paymentRefId: 89,
      }),
    );
    assert.equal(response.status, 202);
    const [row] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(row.state, "provider_outcome_unknown");
    assert.equal(row.reconciliationRequired, true);
  } finally {
    globalThis.fetch = old;
  }
});

test("verification 408 and 429 remain recoverable instead of becoming failed", async () => {
  for (const status of [408, 429]) {
    const fixture = await attempt("redirect_pending", `transient-${status}`);
    const old = globalThis.fetch;
    globalThis.fetch = (async () => new Response("temporary", { status })) as typeof fetch;
    try {
      const response = await handlePayPingCallback(
        callback({
          clientRefId: fixture.clientRefId,
          paymentCode: fixture.paymentCode,
          paymentRefId: 100 + status,
        }),
      );
      assert.equal(response.status, 202);
      const [row] = await db
        .select()
        .from(paymentAttempts)
        .where(eq(paymentAttempts.id, fixture.attemptId));
      assert.equal(row.state, "provider_outcome_unknown");
      assert.equal(row.reconciliationRequired, true);
      assert.equal(row.verificationPaymentRefId, 100 + status);
    } finally {
      globalThis.fetch = old;
    }
  }
});

test(
  "duplicate PayPing form callbacks verify the original amount and settle one payment",
  { timeout: 10_000 },
  async () => {
    const fixture = await attempt("redirect_pending", "duplicate-race");
    const paymentRefId = 244;
    const old = globalThis.fetch;
    const verifyRequests: unknown[] = [];
    let verificationCalls = 0;
    let releaseBoth!: () => void;
    const bothVerified = new Promise<void>((resolve) => {
      releaseBoth = resolve;
    });
    globalThis.fetch = (async (_input, init) => {
      verifyRequests.push(JSON.parse(String(init?.body)));
      verificationCalls += 1;
      if (verificationCalls === 2) releaseBoth();
      await bothVerified;
      return new Response(
        JSON.stringify({
          amount: 100,
          gatewayAmount: 120,
          paymentRefId,
          clientRefId: fixture.clientRefId,
          code: fixture.paymentCode,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const [first, replay] = await Promise.all([
        handlePayPingCallback(
          providerFormCallback({
            clientRefId: fixture.clientRefId,
            paymentCode: fixture.paymentCode,
            paymentRefId,
          }),
        ),
        handlePayPingCallback(
          providerFormCallback({
            clientRefId: fixture.clientRefId,
            paymentCode: fixture.paymentCode,
            paymentRefId,
          }),
        ),
      ]);
      assert.equal(verificationCalls, 2, "both concurrent callbacks reached provider verification");
      assert.deepEqual(verifyRequests, [
        { amount: 100, paymentCode: fixture.paymentCode, paymentRefId },
        { amount: 100, paymentCode: fixture.paymentCode, paymentRefId },
      ]);
      assert.equal(
        [first.status, replay.status].every((status) => status === 200 || status === 202),
        true,
      );
      assert.equal(
        [first.status, replay.status].some((status) => status === 200),
        true,
        "at least one callback must complete or observe the completed settlement",
      );

      const [attemptRow] = await db
        .select()
        .from(paymentAttempts)
        .where(eq(paymentAttempts.id, fixture.attemptId));
      const [order] = await db.select().from(orders).where(eq(orders.id, fixture.orderId));
      const paymentRows = await db
        .select()
        .from(payments)
        .where(eq(payments.orderId, fixture.orderId));
      const paymentLogRows = paymentRows.length
        ? await db.select().from(paymentLogs).where(eq(paymentLogs.paymentId, paymentRows[0]!.id))
        : [];

      assert.equal(attemptRow.state, "settled");
      assert.equal(attemptRow.reconciliationRequired, false);
      assert.equal(attemptRow.providerReferenceId, String(paymentRefId));
      assert.equal(order.status, "paid");
      assert.equal(order.paymentStatus, "verified");
      assert.equal(paymentRows.length, 1, "duplicate callbacks must not create duplicate payments");
      assert.equal(paymentRows[0]?.status, "verified");
      assert.equal(paymentLogRows.filter((entry) => entry.event === "verified").length, 1);
    } finally {
      globalThis.fetch = old;
    }
  },
);

test("verification retry keeps unknown state on HTTP 429", async () => {
  const fixture = await attempt("provider_outcome_unknown", "retry-429");
  await db
    .update(paymentAttempts)
    .set({ verificationPaymentRefId: 129, reconciliationRequired: true })
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const [row] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const old = globalThis.fetch;
  globalThis.fetch = (async () => new Response("rate limited", { status: 429 })) as typeof fetch;
  try {
    await assert.rejects(
      () => retryPayPingVerificationAttempt(db, row),
      /payment_verification_outcome_unknown/,
    );
    const [after] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(after.state, "provider_outcome_unknown");
    assert.equal(after.reconciliationRequired, true);
    assert.equal(after.settlementError, "payping_verification_outcome_unknown");
  } finally {
    globalThis.fetch = old;
  }
});

test("verification retry preserves unknown state on unexpected provider transport error", async () => {
  const fixture = await attempt("provider_outcome_unknown", "retry-network");
  await db
    .update(paymentAttempts)
    .set({ verificationPaymentRefId: 130, reconciliationRequired: true })
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const [row] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const old = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("unexpected fetch failure");
  }) as typeof fetch;
  try {
    await assert.rejects(
      () => retryPayPingVerificationAttempt(db, row),
      /payment_verification_outcome_unknown/,
    );
    const [after] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(after.state, "provider_outcome_unknown");
    assert.equal(after.reconciliationRequired, true);
  } finally {
    globalThis.fetch = old;
  }
});

test("verification retry reuses persisted identifiers and settles exactly once", async () => {
  const fixture = await attempt("provider_outcome_unknown", "retry-success");
  const paymentRefId = 177;
  await db
    .update(paymentAttempts)
    .set({ verificationPaymentRefId: paymentRefId, reconciliationRequired: true })
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const [row] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const old = globalThis.fetch;
  const requestBodies: Record<string, unknown>[] = [];
  globalThis.fetch = (async (_url, init) => {
    requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response(
      JSON.stringify({
        amount: 100,
        paymentRefId,
        clientRefId: fixture.clientRefId,
        code: fixture.paymentCode,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const result = await retryPayPingVerificationAttempt(db, row);
    assert.equal(result.ok, true);
    assert.equal(requestBodies[0]?.amount, 100);
    assert.equal(requestBodies[0]?.paymentCode, fixture.paymentCode);
    assert.equal(requestBodies[0]?.paymentRefId, paymentRefId);
    const [after] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(after.state, "settled");
    assert.equal(after.providerReferenceId, String(paymentRefId));
    const [order] = await db.select().from(orders).where(eq(orders.id, fixture.orderId));
    assert.equal(order.paymentStatus, "verified");
    assert.equal(order.status, "paid");
  } finally {
    globalThis.fetch = old;
  }
});

test("manual-review PayPing attempts can be safely retried without creating a new attempt", async () => {
  const fixture = await attempt("provider_outcome_unknown", "manual-retry");
  const paymentRefId = 188;
  await db
    .update(paymentAttempts)
    .set({
      state: "manual_review",
      verificationPaymentRefId: paymentRefId,
      reconciliationRequired: true,
    })
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const [row] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, fixture.attemptId));
  const old = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        amount: 100,
        paymentRefId,
        clientRefId: fixture.clientRefId,
        code: fixture.paymentCode,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;
  try {
    const result = await retryPayPingVerificationAttempt(db, row);
    assert.equal(result.ok, true);
    const [after] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, fixture.attemptId));
    assert.equal(after.state, "settled");
    assert.equal(
      (await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, fixture.orderId)))
        .length,
      1,
    );
  } finally {
    globalThis.fetch = old;
  }
});

// Synthetic owned orders; all provider traffic in these tests is replaced in-process.
async function retryOrder() {
  sequence += 1;
  const id = `retry-order-${sequence}`;
  const customerId = `retry-customer-${sequence}`;
  await db.insert(customers).values({ id: customerId, fullName: "Synthetic retry owner" });
  await db.insert(orders).values({
    id,
    publicCode: `RETRY-${sequence}`,
    customerId,
    fullName: "Synthetic",
    mobile: "09120000000",
    province: "Test",
    city: "Test",
    addressLine: "Synthetic",
    subtotalIrr: 1000,
    totalIrr: 1000,
    status: "awaiting_payment",
    paymentStatus: "unpaid",
    stockState: "held",
    stockHoldUntil: new Date(Date.now() + 60_000),
  });
  return { id, customerId, key: crypto.randomUUID() };
}

async function mockCreation<T>(
  action: (calls: () => number) => Promise<T>,
  response?: () => Promise<Response>,
) {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (_url, init) => {
    calls += 1;
    assert.equal(String(_url), "https://api.payping.ir/v3/pay");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.amount, 100, "amount comes from the order, in Toman");
    return response
      ? response()
      : Response.json({
          paymentCode: `synthetic-${body.clientRefId}`,
          amount: 100,
          url: `https://api.payping.ir/v3/pay/start/synthetic-${body.clientRefId}`,
        });
  }) as typeof fetch;
  try {
    return await action(() => calls);
  } finally {
    globalThis.fetch = old;
  }
}

test("owned order starts once; fresh browser key resumes the same durable attempt", async () => {
  const f = await retryOrder();
  await mockCreation(async (calls) => {
    const first = await initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
    const replay = await initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
    const newBrowser = await initiatePayPingPaymentForCustomer(
      db,
      f.customerId,
      f.id,
      crypto.randomUUID(),
    );
    assert.deepEqual(replay, first);
    assert.deepEqual(newBrowser, first);
    assert.equal(calls(), 1);
    assert.equal(
      (await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, f.id))).length,
      1,
    );
  });
});

test("wrong owner, expired/missing hold, paid/released orders and invalid key never call provider", async () => {
  const f = await retryOrder();
  await mockCreation(async (calls) => {
    await assert.rejects(
      () => initiatePayPingPaymentForCustomer(db, "other-owner", f.id, f.key),
      /order_not_found/,
    );
    await assert.rejects(
      () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, "invalid"),
      /payment_key_invalid/,
    );
    for (const patch of [
      { stockHoldUntil: null },
      { stockHoldUntil: new Date(Date.now() - 1) },
      { paymentStatus: "verified", stockHoldUntil: new Date(Date.now() + 60_000) },
      { paymentStatus: "unpaid", stockState: "released" },
    ]) {
      await db.update(orders).set(patch).where(eq(orders.id, f.id));
      await assert.rejects(
        () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key),
        /order_not_payable/,
      );
    }
    assert.equal(calls(), 0);
    assert.equal(
      (await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, f.id))).length,
      0,
    );
  });
});

test("concurrent starts create one intent; in-flight creation blocks a replacement", async () => {
  const f = await retryOrder();
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  await mockCreation(
    async (calls) => {
      const first = initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
      await started;
      try {
        await assert.rejects(
          () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, crypto.randomUUID()),
          /payment_reconciliation_required/,
        );
      } finally {
        release();
      }
      await first;
      assert.equal(calls(), 1);
    },
    async () => {
      entered();
      await gate;
      return Response.json({
        paymentCode: `concurrent-${f.key}`,
        amount: 100,
        url: `https://api.payping.ir/v3/pay/start/concurrent-${f.key}`,
      });
    },
  );
});

test("timeout and ambiguous creation rejection persist unknown/reconciliation and block fresh keys", async () => {
  for (const status of [0, 400, 408, 429, 502]) {
    const f = await retryOrder();
    await mockCreation(
      async (calls) => {
        await assert.rejects(
          () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key),
          /payment_reconciliation_required/,
        );
        await assert.rejects(
          () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, crypto.randomUUID()),
          /payment_reconciliation_required/,
        );
        const [row] = await db
          .select()
          .from(paymentAttempts)
          .where(eq(paymentAttempts.orderId, f.id));
        assert.equal(row.state, "provider_outcome_unknown");
        assert.equal(row.reconciliationRequired, true);
        assert.equal(calls(), 1);
      },
      async () => {
        if (!status) throw new DOMException("Synthetic timeout", "TimeoutError");
        return new Response("synthetic rejection", { status });
      },
    );
  }
});

test("unverified cancel callback and verified/settlement states cannot redirect or create a new intent", async () => {
  const f = await retryOrder();
  await mockCreation(async (calls) => {
    const intent = await initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
    const [row] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, intent.attemptId));
    await handlePayPingCallback(
      failedCallback({
        clientRefId: f.key,
        paymentCode: row.providerPaymentCode!,
        errorCode: "cancelled",
      }),
    );
    for (const state of [
      "provider_outcome_unknown",
      "manual_review",
      "provider_verified",
      "local_settlement_pending",
      "settling",
      "settled",
      "unexpected_state",
    ]) {
      await db.update(paymentAttempts).set({ state }).where(eq(paymentAttempts.id, row.id));
      for (const key of [f.key, crypto.randomUUID()])
        await assert.rejects(
          () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, key),
          /payment_reconciliation_required/,
        );
    }
    assert.equal(calls(), 1);
  });
});

test("hold expiry during creation persists provider reference for reconciliation without redirect", async () => {
  const f = await retryOrder();
  await mockCreation(
    async (calls) => {
      await assert.rejects(
        () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key),
        /payment_reconciliation_required/,
      );
      const [row] = await db
        .select()
        .from(paymentAttempts)
        .where(eq(paymentAttempts.orderId, f.id));
      assert.equal(row.providerPaymentCode, `expired-${f.key}`);
      assert.equal(row.state, "provider_outcome_unknown");
      assert.equal(row.reconciliationRequired, true);
      assert.equal(calls(), 1);
    },
    async () => {
      await db
        .update(orders)
        .set({ stockHoldUntil: new Date(Date.now() - 1) })
        .where(eq(orders.id, f.id));
      return Response.json({
        paymentCode: `expired-${f.key}`,
        amount: 100,
        url: `https://api.payping.ir/v3/pay/start/expired-${f.key}`,
      });
    },
  );
});

test("terminal history permits a fresh intent only without unresolved reconciliation", async () => {
  for (const state of ["failed", "cancelled", "expired"]) {
    const f = await retryOrder();
    await db.insert(paymentAttempts).values({
      id: `terminal-${f.key}`,
      orderId: f.id,
      provider: "payping",
      amountIrr: 1000,
      providerAmountToman: 100,
      currency: "IRR",
      idempotencyKey: crypto.randomUUID(),
      state,
      reconciliationRequired: true,
    });
    await mockCreation(async (calls) => {
      await assert.rejects(
        () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key),
        /payment_reconciliation_required/,
      );
      await db
        .update(paymentAttempts)
        .set({ reconciliationRequired: false })
        .where(eq(paymentAttempts.id, `terminal-${f.key}`));
      await initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
      assert.equal(calls(), 1);
    });
  }
});

test("expired redirect and cross-order key reuse never call provider again", async () => {
  const f = await retryOrder();
  const other = await retryOrder();
  await mockCreation(async (calls) => {
    const intent = await initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key);
    await assert.rejects(
      () => initiatePayPingPaymentForCustomer(db, other.customerId, other.id, f.key),
      /payment_key_conflict/,
    );
    await db
      .update(paymentAttempts)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(paymentAttempts.id, intent.attemptId));
    await assert.rejects(
      () => initiatePayPingPaymentForCustomer(db, f.customerId, f.id, f.key),
      /payment_reconciliation_required/,
    );
    assert.equal(calls(), 1);
  });
});

test("registered callback POST over loopback HTTP negotiates safe return without granting order access", async (t) => {
  const handlers = Route.options.server?.handlers;
  assert.ok(handlers && typeof handlers === "object");
  const registered = handlers.POST;
  assert.ok(typeof registered === "function");
  assert.deepEqual(Object.keys(handlers), ["POST"]);
  const networkFetch = globalThis.fetch;
  const ownerId = "http-callback-owner";
  const ownerToken = "synthetic-http-callback-session-only";
  await db
    .insert(customers)
    .values({ id: ownerId, fullName: "Synthetic HTTP owner", mobile: "09121110000" });
  await db.insert(customerSessions).values({
    id: "http-callback-session",
    customerId: ownerId,
    tokenHash: hashSessionToken(ownerToken),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const fixtures = new Map<string, { clientRefId: string; mode: "ok" | "pending" }>();
  let providerCalls = 0;
  globalThis.fetch = (async (url, init) => {
    assert.equal(String(url), "https://api.payping.ir/v3/pay/verify");
    providerCalls += 1;
    const body = JSON.parse(String(init?.body));
    const fixture = fixtures.get(body.paymentCode);
    assert.ok(fixture);
    if (fixture.mode === "pending") return new Response("synthetic outage", { status: 502 });
    return Response.json({
      amount: 100,
      paymentRefId: body.paymentRefId,
      clientRefId: fixture.clientRefId,
      code: body.paymentCode,
    });
  }) as typeof fetch;
  const followedMethods: string[] = [];
  const server = createServer(async (req, res) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers))
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      const method = req.method ?? "GET";
      const web = new Request(`http://127.0.0.1${req.url}`, {
        method,
        headers,
        ...(!["GET", "HEAD"].includes(method)
          ? { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: "half" }
          : {}),
      });
      let response: Response;
      if (new URL(web.url).pathname === "/api/payment/payping/callback") {
        // Invoke the actual registered POST handler; this minimal transport's
        // unsupported-method dispatch is not a full framework-router assertion.
        response =
          method === "POST"
            ? ((await registered({ request: web } as Parameters<typeof registered>[0])) as Response)
            : await handlePayPingCallback(web);
      } else {
        followedMethods.push(method);
        response = await requestHandler(async () => {
          const order = await loadOrder(new URL(web.url).pathname.split("/").at(-1)!);
          return Response.json(
            order ? { publicCode: order.publicCode, isPaid: order.isPaid } : { denied: true },
            { status: order ? 200 : 403 },
          );
        })(web, {});
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500);
      res.end("synthetic adapter failure");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  async function fixture(mode: "ok" | "pending" = "ok") {
    const row = await attempt("redirect_pending", `http-${sequence + 1}`);
    const publicCode = `SH-20261202-B${String(sequence).padStart(3, "0")}`;
    await db
      .update(orders)
      .set({ publicCode, customerId: ownerId })
      .where(eq(orders.id, row.orderId));
    fixtures.set(row.paymentCode, { clientRefId: row.clientRefId, mode });
    return { ...row, publicCode, paymentRefId: 1000 + sequence };
  }
  const form = (
    f: { clientRefId: string; paymentCode: string; paymentRefId: number },
    status = 1,
    amount = 100,
  ) =>
    new URLSearchParams({
      status: String(status),
      errorCode: status ? "" : "cancelled",
      data: JSON.stringify({
        clientRefId: f.clientRefId,
        paymentCode: f.paymentCode,
        paymentRefId: f.paymentRefId,
        amount,
        gatewayAmount: 120,
        returnTo: "https://invalid.example/steal",
      }),
    });
  const post = (body: BodyInit, accept = "text/html", extra: Record<string, string> = {}) =>
    networkFetch(`${origin}/api/payment/payping/callback?returnTo=https://invalid.example/steal`, {
      method: "POST",
      body,
      headers: { accept, ...extra },
      redirect: "manual",
    });
  try {
    await t.test(
      "HTML verified success returns only a bound relative 303; duplicate settles once",
      async () => {
        const f = await fixture();
        const beforeCalls = providerCalls;
        const response = await post(form(f), "text/html, application/json;q=0.5", {
          "x-forwarded-host": "invalid.example",
          origin: "https://invalid.example",
        });
        assert.equal(response.status, 303);
        assert.equal(response.headers.get("location"), `/order/${f.publicCode}`);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(response.headers.get("referrer-policy"), "no-referrer");
        assert.equal(response.headers.get("vary"), "Accept");
        assert.equal(response.headers.get("set-cookie"), null);
        assert.equal(await response.text(), "");
        assert.equal((await post(form(f))).status, 303);
        assert.equal(providerCalls - beforeCalls, 1);
        assert.equal(
          (await db.select().from(payments).where(eq(payments.orderId, f.orderId))).length,
          1,
        );
        const unauthorized = await networkFetch(`${origin}${response.headers.get("location")}`);
        assert.equal(unauthorized.status, 403, "redirect must not mint receipt/session access");
        const followed = await networkFetch(`${origin}/api/payment/payping/callback`, {
          method: "POST",
          body: form(f),
          headers: { accept: "text/html", cookie: `${CUSTOMER_COOKIE}=${ownerToken}` },
        });
        assert.equal(followed.status, 200);
        assert.deepEqual(await followed.json(), { publicCode: f.publicCode, isPaid: true });
        assert.equal(
          followedMethods.at(-1),
          "GET",
          "303 follows with GET, never replays callback POST",
        );
      },
    );
    await t.test(
      "API preferences/default/wildcard/ties retain JSON status and no Location",
      async () => {
        const f = await fixture();
        for (const accept of [
          "application/json",
          "*/*",
          "",
          "text/html;q=0",
          "text/html;q=0.5, application/json;q=1",
          "text/html,application/json",
          "text/html;q=bad",
        ]) {
          const response = await post(form(f), accept);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get("location"), null);
          assert.match(response.headers.get("content-type")!, /application\/json/);
          assert.equal((await response.json()).ok, true);
        }
      },
    );
    await t.test(
      "reported cancellation redirects without declaring failure/payment or making a provider call",
      async () => {
        const f = await fixture();
        const beforeCalls = providerCalls;
        assert.equal((await post(form(f, 0))).status, 303);
        const [row] = await db
          .select()
          .from(paymentAttempts)
          .where(eq(paymentAttempts.id, f.attemptId));
        assert.equal(row.state, "provider_outcome_unknown");
        assert.equal(row.reconciliationRequired, true);
        assert.equal(providerCalls, beforeCalls);
        const page = await networkFetch(`${origin}/order/${f.publicCode}`, {
          headers: { cookie: `${CUSTOMER_COOKIE}=${ownerToken}` },
        });
        assert.equal((await page.json()).isPaid, false);
      },
    );
    await t.test(
      "ambiguous verification gives HTML redirect or API 202 while preserving unknown evidence",
      async () => {
        const f = await fixture("pending");
        assert.equal((await post(form(f))).status, 303);
        const api = await post(form(f), "application/json");
        assert.equal(api.status, 202);
        assert.equal(api.headers.get("location"), null);
        const [row] = await db
          .select()
          .from(paymentAttempts)
          .where(eq(paymentAttempts.id, f.attemptId));
        assert.equal(row.state, "provider_outcome_unknown");
        assert.equal(row.verificationPaymentRefId, f.paymentRefId);
        assert.equal(row.reconciliationRequired, true);
      },
    );
    await t.test(
      "malformed/mismatched/unsupported/oversized requests never redirect or call provider",
      async () => {
        const f = await fixture();
        const beforeCalls = providerCalls;
        const bad = await post(new URLSearchParams({ status: "1", data: "{" }));
        assert.equal(bad.status, 400);
        const mismatch = await post(form(f, 1, 101));
        assert.equal(mismatch.status, 400);
        const unknown = await post(form({ ...f, paymentCode: "unmatched" }));
        assert.equal(unknown.status, 400);
        const plain = await post("not a supported callback");
        assert.equal(plain.status, 415);
        const oversized = await post(new URLSearchParams({ data: "x".repeat(32 * 1024 + 1) }));
        assert.equal(oversized.status, 415);
        const invalidStatus = await post(
          new URLSearchParams({
            status: "99",
            clientRefId: f.clientRefId,
            paymentCode: f.paymentCode,
          }),
        );
        assert.equal(invalidStatus.status, 400);
        const missingRef = await post(
          new URLSearchParams({
            status: "1",
            clientRefId: f.clientRefId,
            paymentCode: f.paymentCode,
            amount: "100",
          }),
        );
        assert.equal(missingRef.status, 400);
        const missingError = await post(
          new URLSearchParams({
            status: "0",
            clientRefId: f.clientRefId,
            paymentCode: f.paymentCode,
          }),
        );
        assert.equal(missingError.status, 400);
        const get = await networkFetch(`${origin}/api/payment/payping/callback`);
        assert.equal(get.status, 405);
        assert.equal(get.headers.get("allow"), "POST");
        for (const response of [
          bad,
          mismatch,
          unknown,
          plain,
          oversized,
          invalidStatus,
          missingRef,
          missingError,
          get,
        ]) {
          assert.equal(response.headers.get("location"), null);
          assert.equal(response.headers.get("cache-control"), "no-store");
        }
        assert.equal(providerCalls, beforeCalls);
      },
    );
  } finally {
    globalThis.fetch = networkFetch;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
