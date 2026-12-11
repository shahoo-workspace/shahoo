import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import test, { before } from "node:test";
import { eq } from "drizzle-orm";
import { requestHandler } from "@tanstack/react-start/server";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import { ensureSeed } from "../db/seed.ts";
import {
  auditLogs,
  customers,
  orders,
  paymentAttempts,
  payments,
  adminUsers,
  adminSessions,
  adminRoles,
  adminRolePermissions,
  adminUserRoles,
} from "../db/schema.ts";
import { hashSessionToken } from "../auth/crypto.ts";
import { ADMIN_COOKIE } from "../auth/cookies.ts";
import { reverseUnsettledPayPingAttempt, reverseUnsettledPayPingForAdmin } from "./reversal.ts";
import { hasPayPingReversalClaim } from "./reversal-claim.ts";
import {
  handlePayPingCallback,
  initiatePayPingPaymentForCustomer,
  retryPayPingVerificationAttempt,
} from "./payping-lifecycle.ts";
import { captureVerifiedPayment, type PaymentProvider } from "./service.ts";
import { loadOrder } from "../commerce/orders.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
let db: Awaited<ReturnType<typeof getDb>>,
  sequence = 0;
before(async () => {
  assert.equal(process.env.DATABASE_URL, undefined, "Only an isolated PGlite process is allowed");
  const pg = await getPglite();
  for (const name of readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  db = await getDb();
  await ensureSeed();
  await db.insert(customers).values({
    id: "reverse-customer",
    mobile: "09120000992",
    fullName: "Synthetic",
    status: "active",
  });
  Object.assign(process.env, {
    NODE_ENV: "production",
    PAYMENT_PROVIDER: "payping",
    PAYPING_LIVE: "1",
    PAYPING_API_KEY: "synthetic-only",
    PAYPING_RETURN_URL: "https://shop.example/api/payment/payping/callback",
    PAYPING_REVERSAL_ENABLED: "1",
  });
  delete process.env.APP_URL;
});
async function row(id: string) {
  return (await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, id)))[0];
}
function callback(f: { key: string; code: string; ref: number }, status = 1) {
  return new Request("https://shop.example/api/payment/payping/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      status,
      amount: 100,
      clientRefId: f.key,
      paymentCode: f.code,
      paymentRefId: f.ref,
      ...(status === 0 ? { errorCode: "payment_cancelled" } : {}),
    }),
  });
}
async function fixture(reversible = true) {
  const n = ++sequence,
    orderId = `reverse-order-${n}`,
    code = `reverse-code-${n}`,
    key = randomUUID(),
    ref = 20000 + n;
  const publicCode = `SH-20261203-${String(n).padStart(4, "0")}`;
  await db.insert(orders).values({
    id: orderId,
    publicCode,
    customerId: "reverse-customer",
    status: "awaiting_payment",
    fullName: "Synthetic",
    mobile: "09120000992",
    province: "Test",
    city: "Test",
    addressLine: "Test",
    subtotalIrr: 1000,
    totalIrr: 1000,
    paymentStatus: "unpaid",
    stockState: "held",
    stockHoldUntil: new Date(Date.now() + 600000),
  });
  const old = globalThis.fetch;
  try {
    process.env.PAYPING_REVERSAL_ENABLED = reversible ? "1" : "0";
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/verify"))
        return Response.json({ amount: 100, code, clientRefId: key, paymentRefId: ref });
      assert.equal(JSON.parse(String(init?.body)).isReversible, reversible ? true : undefined);
      return Response.json({
        paymentCode: code,
        amount: 100,
        url: `https://api.payping.ir/v3/pay/start/${code}`,
      });
    };
    const intent = await initiatePayPingPaymentForCustomer(db, "reverse-customer", orderId, key);
    // Real application verification, followed by deterministic empty-order stock-recovery failure.
    await db
      .update(orders)
      .set({ status: "expired", stockState: "released", stockHoldUntil: null })
      .where(eq(orders.id, orderId));
    assert.equal((await handlePayPingCallback(callback({ key, code, ref }))).status, 202);
    assert.equal((await row(intent.attemptId)).state, "local_settlement_pending");
    return { id: intent.attemptId, orderId, code, key, ref, publicCode };
  } finally {
    process.env.PAYPING_REVERSAL_ENABLED = "1";
    globalThis.fetch = old;
  }
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const providerResponse = (f: Fixture) => ({
  code: f.code,
  clientRefId: f.key,
  paymentRefId: f.ref,
  amount: 100,
  reversedDate: new Date().toISOString(),
  payerName: "synthetic-private",
});
async function inRequest<T>(operation: () => Promise<T>, token?: string) {
  let result!: T, failure: unknown;
  const handler = requestHandler(async () => {
    try {
      result = await operation();
    } catch (error) {
      failure = error;
    }
    return new Response("ok");
  });
  await handler(
    new Request("https://shop.example/admin", {
      headers: token ? { cookie: `${ADMIN_COOKIE}=${token}` } : {},
    }),
    {},
  );
  if (failure) throw failure;
  return result;
}
test("confirmed compensation records one sanitized provider result, retaining order/ledger and reconciliation", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let calls = 0;
  const [before] = await db.select().from(orders).where(eq(orders.id, f.orderId));
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), "https://api.payping.ir/v3/pay/reverse");
    assert.equal(init?.method, "POST");
    return Response.json(providerResponse(f));
  };
  try {
    assert.deepEqual(await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin"), {
      ok: true,
      providerOutcome: "confirmed",
      reconciliationRequired: true,
    });
    assert.equal((await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).ok, true);
    assert.equal(calls, 1);
    const current = await row(f.id);
    assert.equal(current.state, "manual_review");
    assert.equal(current.settlementError, "payping_reversal_confirmed");
    assert.equal(current.providerReferenceId, String(f.ref));
    assert.deepEqual((await db.select().from(orders).where(eq(orders.id, f.orderId)))[0], before);
    assert.equal(
      (await db.select().from(payments).where(eq(payments.orderId, f.orderId))).length,
      0,
    );
    const evidence = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.id, `aud-payping-reverse-result-${f.id}`));
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].metadata?.providerOutcome, "confirmed");
    assert.equal(JSON.stringify(evidence).includes("synthetic-private"), false);
    assert.equal(JSON.stringify(evidence).includes(f.code), false);
  } finally {
    globalThis.fetch = old;
  }
});
test("unknown reversal is durable and never automatically retried, including after flag disable", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("synthetic-private");
  };
  try {
    assert.equal(
      (await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).providerOutcome,
      "unknown",
    );
    assert.equal(
      (await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).providerOutcome,
      "unknown",
    );
    assert.equal(calls, 1);
    process.env.PAYPING_REVERSAL_ENABLED = "0";
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    assert.equal((await handlePayPingCallback(callback(f, 0))).status, 202);
    assert.equal(calls, 1);
    assert.equal((await row(f.id)).settlementError, "payping_reversal_outcome_unknown");
    assert.equal(await hasPayPingReversalClaim(db, f.orderId), true);
  } finally {
    process.env.PAYPING_REVERSAL_ENABLED = "1";
    globalThis.fetch = old;
  }
});
test("legacy provenance, expired window, settled/in-flight states, mismatched evidence and local money records refuse before request", async () => {
  const legacy = await fixture(false),
    old = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      throw new Error("must not call");
    };
    await assert.rejects(
      () => reverseUnsettledPayPingAttempt(db, legacy.id, "synthetic-admin"),
      /not_reversible/,
    );
    for (const patch of [
      { createdAt: new Date(Date.now() - 26 * 60000) },
      { state: "settling" },
      { state: "settled" },
      { state: "provider_outcome_unknown" },
      { verifiedAmountIrr: 2000 },
      { providerReferenceId: "mismatch" },
    ]) {
      globalThis.fetch = old;
      const f = await fixture();
      await db.update(paymentAttempts).set(patch).where(eq(paymentAttempts.id, f.id));
      globalThis.fetch = async () => {
        calls++;
        throw new Error("must not call");
      };
      await assert.rejects(
        () => reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin"),
        /not_reversible/,
      );
    }
    globalThis.fetch = old;
    const f = await fixture();
    await db.insert(payments).values({
      id: "existing-financial",
      orderId: f.orderId,
      provider: "payping",
      status: "failed",
      amountIrr: 1000,
      currency: "IRR",
      idempotencyKey: randomUUID(),
    });
    globalThis.fetch = async () => {
      calls++;
      throw new Error("must not call");
    };
    await assert.rejects(
      () => reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin"),
      /financial_record/,
    );
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = old;
  }
});
test("callback, verification retry and direct capture cannot cross an in-flight reversal claim", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  globalThis.fetch = async () => {
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    await assert.rejects(
      async () =>
        retryPayPingVerificationAttempt(db, {
          ...(await row(f.id)),
          state: "provider_outcome_unknown",
        }),
      /not_retryable/,
    );
    const provider: PaymentProvider = {
      key: "payping",
      configured: () => true,
      createIntent: async () => ({ authority: f.code }),
      verify: async () => ({ ok: true, referenceId: String(f.ref) }),
    };
    // Available held stock would otherwise let this legacy capture path succeed.
    await db
      .update(orders)
      .set({
        status: "awaiting_payment",
        stockState: "held",
        stockHoldUntil: new Date(Date.now() + 600000),
      })
      .where(eq(orders.id, f.orderId));
    const capture = await captureVerifiedPayment(db, {
      orderId: f.orderId,
      idempotencyKey: f.key,
      token: String(f.ref),
      provider,
      amountIrr: 1000,
    });
    assert.equal(capture.ok, false);
    if (!capture.ok) assert.equal(capture.message, "نتیجهٔ بازگشت وجه نیاز به تطبیق دارد.");
    const failedProvider: PaymentProvider = {
      ...provider,
      verify: async () => ({ ok: false, reason: "synthetic-rejection" }),
    };
    await captureVerifiedPayment(db, {
      orderId: f.orderId,
      idempotencyKey: randomUUID(),
      token: String(f.ref),
      provider: failedProvider,
      amountIrr: 1000,
    });
    return Response.json(providerResponse(f));
  };
  try {
    assert.equal(
      (await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).providerOutcome,
      "confirmed",
    );
    assert.equal((await row(f.id)).state, "manual_review");
    assert.equal(
      (await db.select().from(payments).where(eq(payments.orderId, f.orderId))).length,
      0,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test("stale verification success or failure after a reversal claim cannot overwrite the durable outcome", async () => {
  for (const status of [200, 202]) {
    const f = await fixture(),
      old = globalThis.fetch,
      stale = { ...(await row(f.id)), state: "provider_outcome_unknown" };
    globalThis.fetch = async (url) => {
      if (String(url).endsWith("/reverse")) return Response.json(providerResponse(f));
      assert.equal(
        (await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).providerOutcome,
        "confirmed",
      );
      return Response.json(
        { amount: 100, code: f.code, clientRefId: f.key, paymentRefId: f.ref },
        { status },
      );
    };
    try {
      await assert.rejects(
        () => retryPayPingVerificationAttempt(db, stale),
        /reconciliation|outcome_unknown/,
      );
      assert.equal((await row(f.id)).settlementError, "payping_reversal_confirmed");
    } finally {
      globalThis.fetch = old;
    }
  }
});
test("both admin permissions are required; only an eligible admin DTO advertises the action", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  globalThis.fetch = async () => Response.json(providerResponse(f));
  try {
    await assert.rejects(() => inRequest(() => reverseUnsettledPayPingForAdmin(f.id)));
    for (const [label, perms] of [
      ["read", ["read"]],
      ["write", ["write"]],
      ["both", ["read", "write"]],
    ] as const) {
      const id = `reverse-admin-${label}`,
        token = `synthetic-admin-${label}`;
      await db.insert(adminRoles).values({ id, key: id, name: "Synthetic" });
      for (const perm of perms)
        await db
          .insert(adminRolePermissions)
          .values({ roleId: id, permissionId: `perm-orders.${perm}` });
      await db
        .insert(adminUsers)
        .values({ id, fullName: "Synthetic", email: `${id}@example.test`, status: "active" });
      await db.insert(adminUserRoles).values({ adminUserId: id, roleId: id });
      await db.insert(adminSessions).values({
        id,
        adminUserId: id,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(Date.now() + 3600000),
      });
      if (label === "both") {
        assert.equal(
          (await inRequest(() => loadOrder(f.publicCode), token))?.paymentRecovery?.[0]?.canReverse,
          true,
        );
        assert.equal(
          (await inRequest(() => reverseUnsettledPayPingForAdmin(f.id), token)).ok,
          true,
        );
      } else {
        await assert.rejects(() => inRequest(() => reverseUnsettledPayPingForAdmin(f.id), token));
        assert.equal(
          (await inRequest(() => loadOrder(f.publicCode), token))?.paymentRecovery?.[0]
            ?.canReverse ?? false,
          false,
        );
      }
    }
  } finally {
    globalThis.fetch = old;
  }
});

test("interruption after provider response retains the claim and never resends an unknown financial request", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let calls = 0,
    transactions = 0;
  const interrupted = Object.create(db) as typeof db;
  interrupted.transaction = ((...args: Parameters<typeof db.transaction>) => {
    if (++transactions === 2) throw new Error("synthetic-result-store-interruption");
    return db.transaction(...args);
  }) as typeof db.transaction;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(providerResponse(f));
  };
  try {
    await assert.rejects(
      () => reverseUnsettledPayPingAttempt(interrupted, f.id, "synthetic-admin"),
      /interruption/,
    );
    assert.equal(
      (await reverseUnsettledPayPingAttempt(db, f.id, "synthetic-admin")).providerOutcome,
      "unknown",
    );
    assert.equal(calls, 1);
    assert.equal((await row(f.id)).settlementError, "payping_reversal_requested");
    assert.equal(
      (
        await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.id, `aud-payping-reverse-result-${f.id}`))
      ).length,
      0,
    );
  } finally {
    globalThis.fetch = old;
  }
});
