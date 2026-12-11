import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
  customerSessions,
  adminUsers,
  adminSessions,
  adminRoles,
  adminRolePermissions,
  adminUserRoles,
} from "../db/schema.ts";
import { hashSessionToken } from "../auth/crypto.ts";
import { ADMIN_COOKIE, CUSTOMER_COOKIE } from "../auth/cookies.ts";
import {
  cancelUnusedPayPingAttempt,
  cancelUnusedPayPingForCustomer,
  cancelUnusedPayPingForAdmin,
  markExpiredPayPingAttempts,
} from "./cancellation.ts";
import { handlePayPingCallback, initiatePayPingPaymentForCustomer } from "./payping-lifecycle.ts";
import { loadOrder } from "../commerce/orders.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
let db: Awaited<ReturnType<typeof getDb>>,
  sequence = 0;
const actor = { actorType: "customer" as const, actorId: "cancel-customer" };
before(async () => {
  assert.equal(
    process.env.DATABASE_URL,
    undefined,
    "Only an isolated PGlite test process is allowed",
  );
  const pg = await getPglite();
  for (const name of readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort())
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  db = await getDb();
  await ensureSeed();
  await db
    .insert(customers)
    .values({ id: actor.actorId, mobile: "09120000991", fullName: "Synthetic", status: "active" });
  await db.insert(customerSessions).values({
    id: "cancel-session",
    customerId: actor.actorId,
    tokenHash: hashSessionToken("synthetic-customer-session"),
    expiresAt: new Date(Date.now() + 3600000),
  });
  Object.assign(process.env, {
    NODE_ENV: "production",
    PAYMENT_PROVIDER: "payping",
    PAYPING_LIVE: "1",
    PAYPING_API_KEY: "synthetic-only",
    PAYPING_RETURN_URL: "https://shop.example/api/payment/payping/callback",
    PAYPING_CANCEL_ENABLED: "1",
  });
  delete process.env.APP_URL;
});
async function fixture(expired = false) {
  const n = ++sequence,
    orderId = `cancel-order-${n}`,
    id = `cancel-attempt-${n}`,
    clientRefId = `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`,
    code = `cancel-code-${n}`;
  await db.insert(orders).values({
    id: orderId,
    publicCode: `SH-20261203-${String(n).padStart(4, "0")}`,
    customerId: actor.actorId,
    status: "awaiting_payment",
    fullName: "Synthetic",
    mobile: "09120000991",
    province: "Test",
    city: "Test",
    addressLine: "Test",
    subtotalIrr: 1000,
    totalIrr: 1000,
    paymentStatus: "unpaid",
    stockState: "held",
    stockHoldUntil: new Date(Date.now() + 600000),
  });
  await db.insert(paymentAttempts).values({
    id,
    orderId,
    provider: "payping",
    amountIrr: 1000,
    providerAmountToman: 100,
    currency: "IRR",
    idempotencyKey: clientRefId,
    providerRequestRef: clientRefId,
    providerPaymentCode: code,
    state: "redirect_pending",
    expiresAt: new Date(Date.now() + (expired ? -60000 : 60000)),
  });
  return { id, orderId, clientRefId, code };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function row(f: Fixture) {
  return (await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, f.id)))[0];
}
function callback(f: Fixture) {
  return new Request("https://shop.example/api/payment/payping/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      status: 1,
      amount: 100,
      clientRefId: f.clientRefId,
      paymentCode: f.code,
      paymentRefId: 12345,
    }),
  });
}
function provider(f: Fixture, onDelete?: () => Promise<Response>, status = 0): typeof fetch {
  return async (url, init) => {
    if (init?.method === "GET" && String(url) === `https://api.payping.ir/v3/report/${f.code}`)
      return Response.json({
        code: f.code,
        clientRefId: f.clientRefId,
        version: 2,
        paymentStatus: status,
        tries: [],
      });
    if (init?.method === "DELETE" && String(url) === "https://api.payping.ir/v3/pay")
      return onDelete ? onDelete() : new Response(null, { status: 204 });
    throw new Error("Unexpected synthetic provider request");
  };
}
async function inRequest<T>(
  operation: () => Promise<T>,
  token?: string,
  cookie = CUSTOMER_COOKIE,
): Promise<T> {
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
    new Request("https://shop.example/order", {
      headers: token ? { cookie: `${cookie}=${token}` } : {},
    }),
    {},
  );
  if (failure) throw failure;
  return result;
}
test("disabled feature and foreign ownership refuse before provider access", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("must not call");
  };
  try {
    process.env.PAYPING_CANCEL_ENABLED = "0";
    await assert.rejects(() => cancelUnusedPayPingAttempt(db, f.id, actor), /disabled/);
    process.env.PAYPING_CANCEL_ENABLED = "1";
    await assert.rejects(
      () => cancelUnusedPayPingAttempt(db, f.id, { ...actor, actorId: "other" }),
      /not_found/,
    );
    assert.equal(calls, 0);
    assert.equal((await row(f)).state, "redirect_pending");
  } finally {
    process.env.PAYPING_CANCEL_ENABLED = "1";
    globalThis.fetch = old;
  }
});
test("confirmed cancellation is idempotent and preserves order, hold and money; new key can create a fresh intent", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let deletes = 0;
  const [before] = await db.select().from(orders).where(eq(orders.id, f.orderId));
  globalThis.fetch = provider(f, async () => {
    deletes++;
    return new Response(null, { status: 204 });
  });
  try {
    assert.deepEqual(await cancelUnusedPayPingAttempt(db, f.id, actor), {
      ok: true,
      state: "cancelled",
      reconciliationRequired: false,
    });
    assert.equal((await cancelUnusedPayPingAttempt(db, f.id, actor)).ok, true);
    assert.equal(deletes, 1);
    const [after] = await db.select().from(orders).where(eq(orders.id, f.orderId));
    assert.deepEqual(after, before);
    assert.equal(
      (await db.select().from(payments).where(eq(payments.orderId, f.orderId))).length,
      0,
    );
    await assert.rejects(() =>
      initiatePayPingPaymentForCustomer(db, actor.actorId, f.orderId, f.clientRefId),
    );
    globalThis.fetch = async (_url, init) => {
      assert.equal(init?.method, "POST");
      return Response.json({
        paymentCode: "replacement-code",
        amount: 100,
        url: "https://api.payping.ir/v3/pay/start/replacement-code",
      });
    };
    const next = await initiatePayPingPaymentForCustomer(
      db,
      actor.actorId,
      f.orderId,
      "22222222-2222-4222-8222-222222222222",
    );
    assert.equal(next.redirectUrl, "https://api.payping.ir/v3/pay/start/replacement-code");
  } finally {
    globalThis.fetch = old;
  }
});
test("local expiry keeps the active slot and references; only confirmed provider withdrawal permits expired terminal", async () => {
  const f = await fixture(true),
    old = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Expiry must not call a provider");
  };
  try {
    assert.equal(await markExpiredPayPingAttempts(db), 1);
    assert.equal(await markExpiredPayPingAttempts(db), 0);
    const current = await row(f);
    assert.equal(current.state, "provider_outcome_unknown");
    assert.equal(current.providerPaymentCode, f.code);
    assert.equal(current.reconciliationRequired, true);
    await assert.rejects(
      () =>
        initiatePayPingPaymentForCustomer(
          db,
          actor.actorId,
          f.orderId,
          "33333333-3333-4333-8333-333333333333",
        ),
      /reconciliation/,
    );
    globalThis.fetch = provider(f);
    assert.deepEqual(await cancelUnusedPayPingAttempt(db, f.id, actor), {
      ok: true,
      state: "expired",
      reconciliationRequired: false,
    });
    assert.equal(
      (await db.select().from(auditLogs).where(eq(auditLogs.entityId, f.id))).filter(
        (a) => a.action === "payment.deadline_elapsed",
      ).length,
      1,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test("non-unused report and unknown DELETE remain blocking and never issue a second withdrawal", async () => {
  for (const status of [0, 15]) {
    const f = await fixture(),
      old = globalThis.fetch;
    let deletes = 0;
    globalThis.fetch = provider(
      f,
      async () => {
        deletes++;
        return new Response("synthetic-private", { status: 500 });
      },
      status,
    );
    try {
      assert.equal((await cancelUnusedPayPingAttempt(db, f.id, actor)).state, "unknown");
      assert.equal((await cancelUnusedPayPingAttempt(db, f.id, actor)).state, "unknown");
      assert.equal(deletes, status === 0 ? 1 : 0);
      assert.equal((await row(f)).reconciliationRequired, true);
    } finally {
      globalThis.fetch = old;
    }
  }
});
test("callback during withdrawal records evidence and prevents terminal cancellation", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let verifies = 0;
  const withdrawalProvider = provider(f, async () => {
    const response = await handlePayPingCallback(callback(f));
    assert.equal(response.status, 202);
    assert.equal((await row(f)).verificationPaymentRefId, 12345);
    return new Response(null, { status: 204 });
  });
  globalThis.fetch = async (url, init) => {
    if (init?.method === "POST") verifies++;
    return withdrawalProvider(url, init);
  };
  try {
    assert.equal((await cancelUnusedPayPingAttempt(db, f.id, actor)).state, "unknown");
    assert.equal((await row(f)).state, "provider_outcome_unknown");
    assert.equal(verifies, 0);
    globalThis.fetch = async () => {
      verifies++;
      return new Response("pending", { status: 202 });
    };
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    assert.equal(verifies, 1);
  } finally {
    globalThis.fetch = old;
  }
});
test("in-flight verification blocks cancellation before any DELETE", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    assert.equal((await row(f)).verificationPaymentRefId, 12345);
    await assert.rejects(() => cancelUnusedPayPingAttempt(db, f.id, actor), /not_cancellable/);
    return new Response("pending", { status: 202 });
  };
  try {
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = old;
  }
});
test("late positive callback flags contradictory terminal evidence without reopening or settling", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  globalThis.fetch = provider(f);
  try {
    await cancelUnusedPayPingAttempt(db, f.id, actor);
    globalThis.fetch = async () => {
      throw new Error("Late callback must not call provider");
    };
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    assert.equal((await handlePayPingCallback(callback(f))).status, 202);
    const current = await row(f);
    assert.equal(current.state, "cancelled");
    assert.equal(current.reconciliationRequired, true);
    assert.equal(current.verificationPaymentRefId, 12345);
    assert.equal(
      (await db.select().from(auditLogs).where(eq(auditLogs.entityId, f.id))).filter(
        (a) => a.action === "payment.terminal_callback_unverified",
      ).length,
      1,
    );
    await assert.rejects(
      () =>
        initiatePayPingPaymentForCustomer(
          db,
          actor.actorId,
          f.orderId,
          "44444444-4444-4444-8444-444444444444",
        ),
      /reconciliation/,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test("customer authentication/ownership and both admin permissions protect cancellation and DTO", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  globalThis.fetch = provider(f);
  try {
    await assert.rejects(() => inRequest(() => cancelUnusedPayPingForCustomer(f.orderId)));
    await assert.rejects(() =>
      inRequest(() => cancelUnusedPayPingForCustomer("other-order"), "synthetic-customer-session"),
    );
    const customerView = await inRequest(
      () => loadOrder(`SH-20261203-${String(sequence).padStart(4, "0")}`),
      "synthetic-customer-session",
    );
    assert.equal(customerView?.customerPayment?.canCancel, true);
    for (const [label, perms] of [
      ["read", ["read"]],
      ["write", ["write"]],
      ["both", ["read", "write"]],
    ] as const) {
      const id = `cancel-admin-${label}`,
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
      if (label === "both")
        assert.equal(
          (await inRequest(() => cancelUnusedPayPingForAdmin(f.id), token, ADMIN_COOKIE)).ok,
          true,
        );
      else
        await assert.rejects(() =>
          inRequest(() => cancelUnusedPayPingForAdmin(f.id), token, ADMIN_COOKIE),
        );
    }
  } finally {
    globalThis.fetch = old;
  }
});
test("authenticated customer can withdraw only an eligible owned attempt; disabled flag hides action", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  globalThis.fetch = provider(f);
  try {
    process.env.PAYPING_CANCEL_ENABLED = "0";
    const view = await inRequest(
      () => loadOrder(`SH-20261203-${String(sequence).padStart(4, "0")}`),
      "synthetic-customer-session",
    );
    assert.equal(view?.customerPayment?.canCancel, undefined);
    process.env.PAYPING_CANCEL_ENABLED = "1";
    assert.equal(
      (
        await inRequest(
          () => cancelUnusedPayPingForCustomer(f.orderId),
          "synthetic-customer-session",
        )
      ).ok,
      true,
    );
  } finally {
    process.env.PAYPING_CANCEL_ENABLED = "1";
    globalThis.fetch = old;
  }
});
test("verified/reference evidence and amount mismatch reject cancellation without provider work", async () => {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("must not call");
  };
  try {
    for (const patch of [
      { verificationPaymentRefId: 99 },
      { providerReferenceId: "synthetic-reference" },
      { verifiedAt: new Date() },
      { amountIrr: 2000 },
      { state: "provider_verified" },
    ]) {
      const f = await fixture();
      await db.update(paymentAttempts).set(patch).where(eq(paymentAttempts.id, f.id));
      await assert.rejects(() => cancelUnusedPayPingAttempt(db, f.id, actor), /not_cancellable/);
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = old;
  }
});
test("durable prior claim blocks a second provider call after an interrupted cancellation", async () => {
  const f = await fixture(),
    old = globalThis.fetch;
  await db.insert(auditLogs).values({
    id: `aud-payping-cancel-${f.id}`,
    actorType: "customer",
    actorId: actor.actorId,
    action: "payment.cancel_requested",
    entityType: "payment_attempt",
    entityId: f.id,
  });
  await db
    .update(paymentAttempts)
    .set({
      state: "manual_review",
      reconciliationRequired: true,
      settlementError: "payping_cancel_requested",
    })
    .where(eq(paymentAttempts.id, f.id));
  globalThis.fetch = async () => {
    throw new Error("must not repeat withdrawal");
  };
  try {
    assert.equal((await cancelUnusedPayPingAttempt(db, f.id, actor)).state, "unknown");
    assert.equal((await row(f)).state, "manual_review");
  } finally {
    globalThis.fetch = old;
  }
});
test("deadline bookkeeping retains callback evidence and never downgrades persisted verified money", async () => {
  const pending = await fixture(true),
    verified = await fixture(true);
  await db
    .update(paymentAttempts)
    .set({ verificationPaymentRefId: 45678 })
    .where(eq(paymentAttempts.id, pending.id));
  await db
    .update(paymentAttempts)
    .set({ verifiedAt: new Date(), providerReferenceId: "synthetic-verified" })
    .where(eq(paymentAttempts.id, verified.id));
  assert.equal(await markExpiredPayPingAttempts(db), 1);
  assert.equal((await row(pending)).verificationPaymentRefId, 45678);
  assert.equal((await row(pending)).reconciliationRequired, true);
  assert.equal((await row(verified)).state, "redirect_pending");
  assert.equal((await row(verified)).providerReferenceId, "synthetic-verified");
});
