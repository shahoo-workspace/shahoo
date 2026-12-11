#!/usr/bin/env node
/**
 * Disposable real-PostgreSQL verification for CI.
 * Clones only the empty, freshly migrated CI database into uniquely named
 * scratch databases, exercises row-lock contention through two independent
 * clients, then pg_dump/pg_restore round-trips the scratch database.
 * Refuses non-loopback hosts and any source database except shahoo_test.
 */
import { randomUUID, createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/server/db/schema.ts";
import { reserveGuestCheckout } from "../src/server/commerce/guest-checkout-limit.ts";
import { assertReleaseReady, releaseMigrationNames } from "../src/server/db/release-readiness.ts";
import { createHealthHandler } from "../src/server/health.ts";
import { claimCouponUse } from "../src/server/commerce/coupon-claim.ts";
import { commitCheckout } from "../src/server/commerce/checkout.ts";
import { releaseExpiredHolds } from "../src/server/commerce/holds.ts";
import { deliverReconciliationAlerts } from "../src/server/notify/reconciliation-delivery.ts";
import {
  paymentReconciliationQueue,
  recordPaymentReconciliationAlerts,
} from "../src/server/payments/reconciliation.ts";
import {
  cancelUnusedPayPingAttempt,
  markExpiredPayPingAttempts,
} from "../src/server/payments/cancellation.ts";
import { reverseUnsettledPayPingAttempt } from "../src/server/payments/reversal.ts";
import {
  initiatePayPingPaymentForCustomer,
  retryPayPingVerificationAttempt,
} from "../src/server/payments/payping-lifecycle.ts";
import { captureVerifiedPayment } from "../src/server/payments/service.ts";
import { moveOrderStatus } from "../src/server/commerce/fulfillment.ts";

import { resolveClientIp, IP_LOCK_AFTER } from "../src/lib/login-throttle.ts";
import { recordLoginFailure, readThrottle, throttleSubject } from "../src/server/auth/throttle.ts";

import { reserveOtpSend, OTP_SEND_BURST_MAX } from "../src/server/auth/otp-limit.ts";

const execFileAsync = promisify(execFile);
const rawUrl = process.env.DATABASE_URL?.trim();
if (!rawUrl) throw new Error("DATABASE_URL is required");
const baseUrl = new URL(rawUrl);
const loopback = new Set(["127.0.0.1", "localhost", "::1"]);
const baseDatabase = decodeURIComponent(baseUrl.pathname.replace(/^\//, ""));
if (!loopback.has(baseUrl.hostname) || baseDatabase !== "shahoo_test") {
  throw new Error("Refusing to run: only the local CI shahoo_test database is accepted");
}
const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
const sourceDb = "shahoo_mc_" + suffix;
const restoreDb = "shahoo_restore_" + suffix;
const quoteIdent = (value) => '"' + value.replaceAll('"', '""') + '"';
const adminUrl = new URL(baseUrl);
adminUrl.pathname = "/postgres";
const sourceUrl = new URL(baseUrl);
sourceUrl.pathname = "/" + sourceDb;
const restoreUrl = new URL(baseUrl);
restoreUrl.pathname = "/" + restoreDb;
const workDir = await mkdtemp(join(tmpdir(), "shahoo-pg-verify-"));
const admin = new pg.Client({
  connectionString: adminUrl.toString(),
  connectionTimeoutMillis: 10_000,
});
let first, second, sourcePool, restorePool;
let createdSource = false,
  createdRestore = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function clientEnv(database) {
  const env = {
    ...process.env,
    PGHOST: baseUrl.hostname,
    PGPORT: baseUrl.port || "5432",
    PGUSER: decodeURIComponent(baseUrl.username),
    PGDATABASE: database,
  };
  if (baseUrl.password) env.PGPASSWORD = decodeURIComponent(baseUrl.password);
  else delete env.PGPASSWORD;
  const sslmode = baseUrl.searchParams.get("sslmode");
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

async function main() {
  const invariantTests = await execFileAsync(
    process.execPath,
    [
      "--experimental-transform-types",
      "--import",
      "./scripts/ts-alias-register.mjs",
      "--test",
      "src/server/db/migration-financial-invariants.test.ts",
    ],
    {
      env: { ...process.env, NODE_ENV: "test", SHAHOO_INVARIANT_TEST_POSTGRES_URL: rawUrl },
      timeout: 120_000,
    },
  );
  console.log(invariantTests.stdout);
  await admin.connect();
  await admin.query(
    "CREATE DATABASE " + quoteIdent(sourceDb) + " TEMPLATE " + quoteIdent(baseDatabase),
  );
  createdSource = true;

  first = new pg.Client({
    connectionString: sourceUrl.toString(),
    connectionTimeoutMillis: 10_000,
  });
  second = new pg.Client({
    connectionString: sourceUrl.toString(),
    connectionTimeoutMillis: 10_000,
  });
  await Promise.all([first.connect(), second.connect()]);
  // Exercise the real application checkout transaction on this isolated clone.
  const appPool = new pg.Pool({ connectionString: sourceUrl.toString(), max: 4 });
  try {
    const appDb = drizzle(appPool, { schema });
    const releaseNames = await releaseMigrationNames();
    const releaseClient = await appPool.connect();
    const releaseSql = {
      query: async (text, params) => (await releaseClient.query(text, params)).rows,
    };
    try {
      await releaseClient.query("BEGIN READ ONLY");
      await assertReleaseReady(releaseSql, releaseNames);
      await releaseClient.query("COMMIT");
      for (const statement of [
        "DELETE FROM _migrations WHERE name='0026_coupon_per_customer_limit.sql'",
        "INSERT INTO _migrations(name) VALUES ('9999_unreviewed.sql')",
        "ALTER TABLE coupons RENAME COLUMN per_customer_limit TO hidden_fixture_limit",
      ]) {
        await releaseClient.query("BEGIN");
        let rejected = false;
        try {
          await releaseClient.query(statement);
          try {
            await assertReleaseReady(releaseSql, releaseNames);
          } catch (error) {
            if (error?.message !== "release_schema_incompatible" && error?.code !== "42703")
              throw error;
            rejected = true;
          }
        } finally {
          await releaseClient.query("ROLLBACK");
        }
        if (!rejected)
          throw new Error("Release readiness admitted an incompatible disposable schema");
      }
      await assertReleaseReady(releaseSql, releaseNames);
      console.log(
        "[postgres-release-check] PASS — read-only compatibility; missing/newer ledger and missing required column rejected, fixtures rolled back",
      );
    } finally {
      releaseClient.release();
    }

    await appPool.query(`
      INSERT INTO customers (id, full_name, mobile) VALUES ('ci-coupon-account', 'Synthetic', '09120000991');
      INSERT INTO coupons (id, code, amount_off_irr, per_customer_limit) VALUES ('ci-coupon-limit', 'CI-ACCOUNT-LIMIT', 1000, 1);
    `);
    let signalClaim;
    const claimed = new Promise((resolve) => {
      signalClaim = resolve;
    });
    const firstClaim = appDb.transaction(async (tx) => {
      const result = await claimCouponUse(tx, {
        couponId: "ci-coupon-limit",
        customerId: "ci-coupon-account",
        mobile: "09120000992",
      });
      signalClaim();
      await delay(100);
      if (result === "ok")
        await tx.insert(schema.orders).values({
          id: "ci-coupon-order",
          publicCode: "SH-20261211-CPN1",
          customerId: "ci-coupon-account",
          status: "paid",
          paymentStatus: "verified",
          stockState: "captured",
          couponId: "ci-coupon-limit",
          fullName: "Synthetic",
          mobile: "09120000992",
          province: "Test",
          city: "Test",
          addressLine: "Synthetic",
          subtotalIrr: 10000,
          totalIrr: 9000,
          discountIrr: 1000,
        });
      return result;
    });
    await claimed;
    const secondClaim = appDb.transaction((tx) =>
      claimCouponUse(tx, {
        couponId: "ci-coupon-limit",
        customerId: "ci-coupon-account",
        mobile: "09120000993",
      }),
    );
    const couponResults = await Promise.all([firstClaim, secondClaim]);
    if (couponResults[0] !== "ok" || couponResults[1] !== "per_customer")
      throw new Error(
        "Concurrent account coupon limit was bypassed using different delivery mobiles",
      );
    console.log(
      "[postgres-deep-check] account coupon limit serializes different delivery mobiles across independent connections",
    );

    for (const aliases of [
      ["2001:db8::35", "2001:0db8:0:0:0:0:0:0035"],
      ["192.0.2.35", "::ffff:192.0.2.35", "0:0:0:0:0:ffff:c000:0223"],
    ]) {
      const subjects = aliases.map((address) => {
        const ip = resolveClientIp({
          trustProxy: true,
          forwardedFor: address,
          socketAddress: null,
        });
        if (!ip) throw new Error("Synthetic proxy identity was rejected");
        return throttleSubject("admin_login_ip", ip);
      });
      if (new Set(subjects).size !== 1)
        throw new Error("Equivalent IP aliases do not share one budget identity");
      const now = Date.now();
      await Promise.all(
        Array.from({ length: IP_LOCK_AFTER + 5 }, (_, index) =>
          recordLoginFailure(appDb, {
            scope: "admin_login_ip",
            subjectHash: subjects[index % subjects.length],
            now,
          }),
        ),
      );
      const state = await readThrottle(appDb, "admin_login_ip", subjects[0]);
      if (state.failures !== IP_LOCK_AFTER || !state.lockedUntil || state.lockedUntil <= now)
        throw new Error("Concurrent canonical IP budget did not lock at the existing limit");
      const rows = await appPool.query(
        "SELECT count(*)::int AS n FROM auth_throttle WHERE scope=$1 AND subject_hash=ANY($2::text[])",
        ["admin_login_ip", subjects],
      );
      if (rows.rows[0].n !== 1) throw new Error("IP aliases created multiple durable budget rows");
    }
    console.log(
      "[postgres-deep-check] IPv6 and mapped-IPv4 aliases share bounded durable budgets under concurrent writers",
    );
    await appPool.query(`
      INSERT INTO product_categories (id, slug, name, short_name, is_active)
        VALUES ('ci-cat', 'ci-natural', 'Natural', 'Natural', true);
      INSERT INTO products (id, category_id, slug, sku, name, status)
        VALUES ('ci-prod', 'ci-cat', 'ci-oil', 'CI-PROD', 'CI Oil', 'published');
      INSERT INTO product_variants (id, product_id, sku, label, price_irr, status)
        VALUES ('ci-var', 'ci-prod', 'CI-VAR', 'Bottle', 100000, 'active');
      INSERT INTO inventory (variant_id, on_hand, reserved, low_stock_threshold)
        VALUES ('ci-var', 3, 0, 1);
      INSERT INTO shipping_methods (id, key, title, price_irr, is_active)
        VALUES ('ci-ship', 'ci-post', 'CI Post', 0, true);
      INSERT INTO customers (id, mobile, full_name, status)
        VALUES ('ci-customer-a', '09120000001', 'CI Customer A', 'active'),
               ('ci-customer-b', '09120000002', 'CI Customer B', 'active');
      INSERT INTO admin_users (id, email, full_name, status)
        VALUES ('ci-admin', 'ci-admin@example.invalid', 'CI Admin', 'active');
      INSERT INTO carts (id, customer_id) VALUES ('ci-cart-a', 'ci-customer-a'), ('ci-cart-b', 'ci-customer-b');
      INSERT INTO cart_items (id, cart_id, variant_id, quantity)
        VALUES ('ci-line-a', 'ci-cart-a', 'ci-var', 2),
               ('ci-line-b', 'ci-cart-b', 'ci-var', 2);
    `);
    const common = {
      fullName: "CI Buyer",
      mobile: "09120000001",
      province: "تهران",
      city: "تهران",
      addressLine: "CI Test Address",
      postalCode: "1234567890",
      plaque: "1",
      unit: "1",
      customerNote: "",
      shippingMethodId: "ci-ship",
      couponCode: "",
      addressId: null,
    };
    const outcomes = await Promise.all([
      commitCheckout(
        appDb,
        { ...common, idempotencyKey: "ci-checkout-a" },
        { id: "ci-cart-a", customerId: "ci-customer-a", buyerKey: "c:ci-customer-a" },
        { id: "ci-customer-a", fullName: "CI Customer A", mobile: "09120000001" },
      ),
      commitCheckout(
        appDb,
        { ...common, idempotencyKey: "ci-checkout-b", mobile: "09120000002" },
        { id: "ci-cart-b", customerId: "ci-customer-b", buyerKey: "c:ci-customer-b" },
        { id: "ci-customer-b", fullName: "CI Customer B", mobile: "09120000002" },
      ),
    ]);
    if (outcomes.filter((x) => x.ok).length !== 1 || outcomes.filter((x) => !x.ok).length !== 1) {
      throw new Error(
        "Application checkout race did not produce exactly one success and one safe rejection: " +
          JSON.stringify(outcomes),
      );
    }
    const appState = await appPool.query(`
      SELECT (SELECT count(*)::int FROM orders WHERE idempotency_key IN ('ci-checkout-a','ci-checkout-b')) AS orders,
             (SELECT reserved FROM inventory WHERE variant_id='ci-var') AS reserved,
             (SELECT count(*)::int FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE idempotency_key IN ('ci-checkout-a','ci-checkout-b'))) AS order_items,
             (SELECT count(*)::int FROM cart_items WHERE cart_id IN ('ci-cart-a','ci-cart-b')) AS remaining_lines
    `);
    const state = appState.rows[0];
    if (
      state.orders !== 1 ||
      state.reserved !== 2 ||
      state.order_items !== 1 ||
      state.remaining_lines !== 1
    ) {
      throw new Error(
        "Application checkout race left inconsistent state: " + JSON.stringify(state),
      );
    }
    const createdOrder = await appPool.query(
      "SELECT id FROM orders WHERE idempotency_key IN ('ci-checkout-a','ci-checkout-b')",
    );
    if (createdOrder.rowCount !== 1)
      throw new Error("Expected exactly one checkout order before hold expiry test");
    const checkoutOrderId = createdOrder.rows[0].id;
    await appPool.query(
      "UPDATE orders SET stock_hold_until = NOW() - INTERVAL '1 minute' WHERE id = $1",
      [checkoutOrderId],
    );
    const releaseResults = await Promise.all([
      releaseExpiredHolds(appDb),
      releaseExpiredHolds(appDb),
    ]);
    if (releaseResults[0] + releaseResults[1] !== 1) {
      throw new Error(
        "Concurrent expired-hold workers did not release exactly one order: " +
          JSON.stringify(releaseResults),
      );
    }
    const releasedState = await appPool.query(
      `SELECT o.status, o.stock_state, i.on_hand, i.reserved,
              (SELECT count(*)::int FROM order_events e WHERE e.order_id = o.id AND e.status = 'expired') AS expired_events,
              (SELECT count(*)::int FROM audit_logs a WHERE a.entity_id = o.id AND a.action = 'order.hold_released') AS release_audits
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       JOIN inventory i ON i.variant_id = oi.variant_id WHERE o.id = $1`,
      [checkoutOrderId],
    );
    const released = releasedState.rows[0];
    if (
      !released ||
      released.status !== "expired" ||
      released.stock_state !== "released" ||
      released.on_hand !== 3 ||
      released.reserved !== 0 ||
      released.expired_events !== 1 ||
      released.release_audits !== 1
    ) {
      throw new Error("Expired-hold release left inconsistent state: " + JSON.stringify(released));
    }
    const localVerifiedProvider = {
      key: "payping",
      configured: () => true,
      async createIntent(input) {
        return { authority: "ci-local-" + input.idempotencyKey };
      },
      async verify(input) {
        return { ok: true, referenceId: "ci-local-reference-" + input.authority };
      },
    };
    const paymentResults = await Promise.all([
      captureVerifiedPayment(appDb, {
        orderId: checkoutOrderId,
        idempotencyKey: "ci-payment-capture-once",
        token: "ci-local-token",
        provider: localVerifiedProvider,
      }),
      captureVerifiedPayment(appDb, {
        orderId: checkoutOrderId,
        idempotencyKey: "ci-payment-capture-once",
        token: "ci-local-token",
        provider: localVerifiedProvider,
      }),
    ]);
    if (paymentResults.filter((x) => x.ok).length !== 1) {
      throw new Error(
        "Concurrent payment capture did not produce exactly one success: " +
          JSON.stringify(paymentResults),
      );
    }
    const capturedState = await appPool.query(
      `SELECT o.status, o.payment_status, o.stock_state, i.on_hand, i.reserved,
              (SELECT count(*)::int FROM payments p WHERE p.order_id = o.id AND p.status = 'verified') AS verified_payments,
              (SELECT count(*)::int FROM payment_logs pl JOIN payments p ON p.id = pl.payment_id WHERE p.order_id = o.id AND pl.event = 'verified') AS verified_logs,
              (SELECT count(*)::int FROM order_events e WHERE e.order_id = o.id AND e.status = 'paid') AS paid_events,
              (SELECT count(*)::int FROM audit_logs a WHERE a.entity_id = o.id AND a.action = 'payment.verified') AS payment_audits
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       JOIN inventory i ON i.variant_id = oi.variant_id WHERE o.id = $1`,
      [checkoutOrderId],
    );
    const captured = capturedState.rows[0];
    if (
      !captured ||
      captured.status !== "paid" ||
      captured.payment_status !== "verified" ||
      captured.stock_state !== "captured" ||
      captured.on_hand !== 1 ||
      captured.reserved !== 0 ||
      captured.verified_payments !== 1 ||
      captured.verified_logs !== 1 ||
      captured.paid_events !== 1 ||
      captured.payment_audits !== 1
    ) {
      throw new Error(
        "Concurrent payment capture left inconsistent state: " + JSON.stringify(captured),
      );
    }
    // Exercise the real order-transition transaction under two concurrent cancellation requests.
    await appPool.query(
      "UPDATE inventory SET on_hand = 3, reserved = 1 WHERE variant_id = 'ci-var'",
    );
    await appPool.query(`
      INSERT INTO orders (
        id, public_code, status, full_name, mobile, province, city, address_line,
        subtotal_irr, total_irr, payment_status, stock_state, stock_hold_until
      ) VALUES (
        'ci-cancel-order', 'SH-20261120-CANCEL', 'awaiting_payment', 'CI Buyer',
        '09120000001', 'تهران', 'تهران', 'CI cancellation address',
        100000, 100000, 'unpaid', 'held', NOW() + INTERVAL '1 hour'
      );
      INSERT INTO order_items (
        id, order_id, variant_id, product_name, variant_label, sku, quantity, unit_price_irr, line_total_irr
      ) VALUES (
        'ci-cancel-item', 'ci-cancel-order', 'ci-var', 'CI Oil', 'Bottle', 'CI-VAR',
        1, 100000, 100000
      );
    `);
    const cancellationResults = await Promise.all([
      moveOrderStatus(
        appDb,
        "ci-admin",
        "SH-20261120-CANCEL",
        "cancelled",
        "CI concurrent cancellation",
      ),
      moveOrderStatus(
        appDb,
        "ci-admin",
        "SH-20261120-CANCEL",
        "cancelled",
        "CI concurrent cancellation",
      ),
    ]);
    if (
      cancellationResults.filter((x) => x.ok).length !== 1 ||
      cancellationResults.filter((x) => !x.ok).length !== 1
    ) {
      throw new Error(
        "Concurrent order cancellation did not produce exactly one transition: " +
          JSON.stringify(cancellationResults),
      );
    }
    const cancelledState = await appPool.query(`
      SELECT o.status, o.stock_state, i.on_hand, i.reserved,
             (SELECT count(*)::int FROM order_events e WHERE e.order_id = o.id AND e.status = 'cancelled') AS cancel_events,
             (SELECT count(*)::int FROM inventory_logs l WHERE l.order_id = o.id AND l.reason = 'release_cancelled') AS release_logs,
             (SELECT count(*)::int FROM audit_logs a WHERE a.entity_id = o.id AND a.action = 'order.status') AS status_audits,
             (SELECT count(*)::int FROM notifications n WHERE n.order_id = o.id AND n.event_key = 'order.status') AS status_notices
      FROM orders o JOIN order_items oi ON oi.order_id = o.id
      JOIN inventory i ON i.variant_id = oi.variant_id WHERE o.id = 'ci-cancel-order'
    `);
    const cancelled = cancelledState.rows[0];
    if (
      !cancelled ||
      cancelled.status !== "cancelled" ||
      cancelled.stock_state !== "released" ||
      cancelled.on_hand !== 3 ||
      cancelled.reserved !== 0 ||
      cancelled.cancel_events !== 1 ||
      cancelled.release_logs !== 1 ||
      cancelled.status_audits !== 1 ||
      cancelled.status_notices !== 1
    ) {
      throw new Error(
        "Concurrent order cancellation left inconsistent state: " + JSON.stringify(cancelled),
      );
    }
    // Actual independent connections, synthetic owned order and in-process provider.
    // Existing loopback/shahoo_test guard and scratch clone apply to this probe too.
    await appPool.query(`INSERT INTO orders (id, public_code, customer_id, status, full_name, mobile, province, city, address_line, subtotal_irr, total_irr, payment_status, stock_state, stock_hold_until)
      VALUES ('ci-retry-order', 'CI-RETRY', 'ci-customer-a', 'awaiting_payment', 'Synthetic', '09120000001', 'Test', 'Test', 'Test', 1000, 1000, 'unpaid', 'held', now() + interval '5 minutes')`);
    const priorFetch = globalThis.fetch;
    const providerNames = [
      "NODE_ENV",
      "PAYMENT_PROVIDER",
      "PAYPING_LIVE",
      "PAYPING_API_KEY",
      "PAYPING_RETURN_URL",
      "APP_URL",
      "PAYPING_CANCEL_ENABLED",
      "PAYPING_REVERSAL_ENABLED",
    ];
    const priorEnv = Object.fromEntries(providerNames.map((name) => [name, process.env[name]]));
    let creationCalls = 0;
    try {
      Object.assign(process.env, {
        NODE_ENV: "production",
        PAYMENT_PROVIDER: "payping",
        PAYPING_LIVE: "1",
        PAYPING_API_KEY: "synthetic-only",
        PAYPING_RETURN_URL: "https://shop.example/api/payment/payping/callback",
        APP_URL: "https://shop.example",
      });
      globalThis.fetch = async (url, init) => {
        if (String(url) !== "https://api.payping.ir/v3/pay")
          throw new Error("Unexpected mocked provider URL");
        creationCalls += 1;
        const body = JSON.parse(String(init?.body));
        if (body.amount !== 100) throw new Error("Retry amount was not derived from stored order");
        return Response.json({
          paymentCode: "ci-retry-code",
          amount: 100,
          url: "https://api.payping.ir/v3/pay/start/ci-retry-code",
        });
      };
      const starts = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          initiatePayPingPaymentForCustomer(appDb, "ci-customer-a", "ci-retry-order", randomUUID()),
        ),
      );
      if (!starts.some((r) => r.status === "fulfilled") || creationCalls !== 1)
        throw new Error("Concurrent payment retry created duplicate intents or no usable result");
      for (const result of starts) {
        if (
          result.status === "rejected" &&
          result.reason?.message !== "payment_reconciliation_required"
        )
          throw result.reason;
      }
      const replay = await initiatePayPingPaymentForCustomer(
        appDb,
        "ci-customer-a",
        "ci-retry-order",
        randomUUID(),
      );
      if (
        replay.redirectUrl !== "https://api.payping.ir/v3/pay/start/ci-retry-code" ||
        creationCalls !== 1
      )
        throw new Error("New browser key did not resume original intent");
      const retryRows = await appPool.query(
        "SELECT state FROM payment_attempts WHERE order_id='ci-retry-order'",
      );
      const retryAudits = await appPool.query(
        "SELECT count(*)::int AS count FROM audit_logs WHERE action='payment.initiated' AND metadata->>'orderId'='ci-retry-order'",
      );
      if (
        retryRows.rows.length !== 1 ||
        retryRows.rows[0].state !== "redirect_pending" ||
        retryAudits.rows[0].count !== 1
      )
        throw new Error("Retry attempt/audit was duplicated or inconsistent");
      console.log(
        "[postgres-payment-retry] PASS — four independent-connection starts created one durable intent/audit and resumed it without another provider call",
      );
      process.env.PAYPING_CANCEL_ENABLED = "1";
      const attempt = (
        await appPool.query(
          "SELECT id, idempotency_key FROM payment_attempts WHERE order_id='ci-retry-order'",
        )
      ).rows[0];
      let withdrawals = 0;
      globalThis.fetch = async (url, init) => {
        if (
          init?.method === "GET" &&
          String(url) === "https://api.payping.ir/v3/report/ci-retry-code"
        ) {
          return Response.json({
            code: "ci-retry-code",
            clientRefId: attempt.idempotency_key,
            version: 2,
            paymentStatus: 0,
            tries: [],
          });
        }
        if (init?.method === "DELETE" && String(url) === "https://api.payping.ir/v3/pay") {
          withdrawals++;
          return new Response(null, { status: 204 });
        }
        throw new Error("Unexpected mocked withdrawal request");
      };
      const cancellations = await Promise.all(
        Array.from({ length: 4 }, () =>
          cancelUnusedPayPingAttempt(appDb, attempt.id, {
            actorType: "customer",
            actorId: "ci-customer-a",
          }),
        ),
      );
      const cancellationState = (
        await appPool.query(
          "SELECT state, reconciliation_required FROM payment_attempts WHERE id=$1",
          [attempt.id],
        )
      ).rows[0];
      const claims = (
        await appPool.query(
          "SELECT count(*)::int AS count FROM audit_logs WHERE entity_id=$1 AND action='payment.cancel_requested'",
          [attempt.id],
        )
      ).rows[0].count;
      const held = (
        await appPool.query(
          "SELECT payment_status, stock_state FROM orders WHERE id='ci-retry-order'",
        )
      ).rows[0];
      if (
        !cancellations.some((r) => r.ok) ||
        withdrawals !== 1 ||
        claims !== 1 ||
        cancellationState.state !== "cancelled" ||
        cancellationState.reconciliation_required ||
        held.payment_status !== "unpaid" ||
        held.stock_state !== "held"
      )
        throw new Error(
          "Concurrent withdrawal duplicated provider work or changed order/hold state",
        );
      console.log(
        "[postgres-payment-withdrawal] PASS — four independent-connection cancellations produced one claim/DELETE and preserved unpaid order/hold",
      );
      await appPool.query(
        "UPDATE payment_attempts SET state='redirect_pending', reconciliation_required=false, expires_at=now()-interval '1 minute', settlement_error=NULL WHERE id=$1",
        [attempt.id],
      );
      globalThis.fetch = async () => {
        throw new Error("Deadline bookkeeping must not contact a provider");
      };
      const deadlines = await Promise.all(
        Array.from({ length: 4 }, () => markExpiredPayPingAttempts(appDb)),
      );
      const expiryAudits = (
        await appPool.query(
          "SELECT count(*)::int AS count FROM audit_logs WHERE entity_id=$1 AND action='payment.deadline_elapsed'",
          [attempt.id],
        )
      ).rows[0].count;
      if (deadlines.reduce((sum, n) => sum + n, 0) !== 1 || expiryAudits !== 1)
        throw new Error("Concurrent expiry bookkeeping duplicated the transition/audit");
      console.log(
        "[postgres-payment-deadline] PASS — four independent connections recorded one recoverable deadline transition/audit without provider calls",
      );
      process.env.PAYPING_REVERSAL_ENABLED = "1";
      await appPool.query(`INSERT INTO orders (id, public_code, customer_id, status, full_name, mobile, province, city, address_line, subtotal_irr, total_irr, payment_status, stock_state, stock_hold_until)
        VALUES ('ci-reversal-order', 'CI-REVERSAL', 'ci-customer-a', 'awaiting_payment', 'Synthetic', '09120000001', 'Test', 'Test', 'Test', 1000, 1000, 'unpaid', 'held', now()+interval '5 minutes')`);
      const reversalKey = randomUUID();
      globalThis.fetch = async (url, init) => {
        if (String(url).endsWith("/verify"))
          return Response.json({
            code: "ci-reversal-code",
            clientRefId: reversalKey,
            amount: 100,
            paymentRefId: 44444,
          });
        if (JSON.parse(String(init?.body)).isReversible !== true)
          throw new Error("Reversibility was not explicitly requested");
        return Response.json({
          paymentCode: "ci-reversal-code",
          amount: 100,
          url: "https://api.payping.ir/v3/pay/start/ci-reversal-code",
        });
      };
      const reverseIntent = await initiatePayPingPaymentForCustomer(
        appDb,
        "ci-customer-a",
        "ci-reversal-order",
        reversalKey,
      );
      await appPool.query(
        "UPDATE orders SET status='expired', stock_state='released', stock_hold_until=NULL WHERE id='ci-reversal-order'",
      );
      await appPool.query(
        "UPDATE payment_attempts SET state='provider_outcome_unknown', verification_payment_ref_id=44444, reconciliation_required=true WHERE id=$1",
        [reverseIntent.attemptId],
      );
      const [verifyCandidate] = await appDb
        .select()
        .from(schema.paymentAttempts)
        .where(eq(schema.paymentAttempts.id, reverseIntent.attemptId));
      let settlementFailed = false;
      try {
        await retryPayPingVerificationAttempt(appDb, verifyCandidate);
      } catch (error) {
        if (error?.message !== "payment_reconciliation_required") throw error;
        settlementFailed = true;
      }
      if (!settlementFailed) throw new Error("Synthetic stock recovery unexpectedly succeeded");
      let reversals = 0;
      globalThis.fetch = async (url) => {
        if (String(url) !== "https://api.payping.ir/v3/pay/reverse")
          throw new Error("Unexpected mocked compensation request");
        reversals++;
        return Response.json({
          code: "ci-reversal-code",
          clientRefId: reversalKey,
          amount: 100,
          paymentRefId: 44444,
          reversedDate: new Date().toISOString(),
        });
      };
      const reversed = await Promise.all(
        Array.from({ length: 4 }, () =>
          reverseUnsettledPayPingAttempt(appDb, reverseIntent.attemptId, "ci-admin"),
        ),
      );
      const reversalAudits = (
        await appPool.query("SELECT action, metadata FROM audit_logs WHERE id IN ($1,$2)", [
          `aud-payping-reverse-${reverseIntent.attemptId}`,
          `aud-payping-reverse-result-${reverseIntent.attemptId}`,
        ])
      ).rows;
      const reversalState = (
        await appPool.query(
          "SELECT state, reconciliation_required, settlement_error FROM payment_attempts WHERE id=$1",
          [reverseIntent.attemptId],
        )
      ).rows[0];
      const compensationMoney = (
        await appPool.query(
          "SELECT count(*)::int AS count FROM payments WHERE order_id='ci-reversal-order'",
        )
      ).rows[0].count;
      if (
        !reversed.some((r) => r.ok) ||
        reversals !== 1 ||
        reversalAudits.length !== 2 ||
        !reversalAudits.some((a) => a.metadata.providerOutcome === "confirmed") ||
        reversalState.state !== "manual_review" ||
        !reversalState.reconciliation_required ||
        reversalState.settlement_error !== "payping_reversal_confirmed" ||
        compensationMoney !== 0
      )
        throw new Error(
          "Concurrent compensation duplicated provider work, lost its result or created a ledger refund",
        );
      console.log(
        "[postgres-payment-compensation] PASS — verified stock shortfall and four independent reversals produced one request/result, preserving reconciliation and separate ledger",
      );
    } finally {
      globalThis.fetch = priorFetch;
      for (const name of providerNames) {
        if (priorEnv[name] === undefined) delete process.env[name];
        else process.env[name] = priorEnv[name];
      }
    }
    await appPool.query(
      "UPDATE payment_attempts SET state='provider_outcome_unknown', reconciliation_required=true, created_at=now()-interval '1 hour', settlement_error='synthetic-private-diagnostic' WHERE order_id='ci-retry-order'",
    );
    const alertRace = await Promise.all(
      Array.from({ length: 4 }, () => recordPaymentReconciliationAlerts(appDb)),
    );
    // The failed-compensation fixture deliberately remains in reconciliation too.
    // Assert every exact diagnostic ID, rather than overlooking that additional case.
    const alertAttempts = (
      await appPool.query(
        "SELECT id,order_id FROM payment_attempts WHERE order_id IN ('ci-retry-order','ci-reversal-order')",
      )
    ).rows;
    if (alertAttempts.length !== 2) throw new Error("Expected both independent payment fixtures");
    const expectedAlerts = alertAttempts
      .flatMap((a) => [
        `pay-recon:new:${a.id}`,
        ...(a.order_id === "ci-retry-order" ? [`pay-recon:aged:${a.id}`] : []),
      ])
      .sort();
    const savedAlerts = (
      await appPool.query("SELECT id FROM ops_diagnostics WHERE id LIKE 'pay-recon:%' ORDER BY id")
    ).rows
      .map((a) => a.id)
      .sort();
    if (
      alertRace.reduce((sum, n) => sum + n, 0) !== 3 ||
      JSON.stringify(savedAlerts) !== JSON.stringify(expectedAlerts) ||
      (await recordPaymentReconciliationAlerts(appDb)) !== 0
    )
      throw new Error("Concurrent reconciliation diagnostics duplicated or were lost");
    const reconciliation = await paymentReconciliationQueue(appDb, "CI-RETRY");
    if (
      reconciliation.rows.length !== 1 ||
      JSON.stringify(reconciliation).includes("synthetic-private-diagnostic") ||
      JSON.stringify(reconciliation).includes("ci-retry-code")
    )
      throw new Error("Reconciliation queue lost a case or leaked private evidence");
    console.log(
      "[postgres-reconciliation] PASS — four independent workers recorded the exact new/aged retry pair plus one new compensation diagnostic; replay deduplicated and queue omitted private provider evidence",
    );
    const deliveryEnv = {
      NODE_ENV: "production",
      SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "1",
      SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://ops.example.test/receive",
      SHAHOO_OPS_ALERT_WEBHOOK_KEY: "synthetic-ops-alert-key-only-for-tests",
    };
    const deliveryCalls = [];
    const deliveryFetch = async (url, init) => {
      if (
        String(url) !== deliveryEnv.SHAHOO_OPS_ALERT_WEBHOOK_URL ||
        init?.method !== "POST" ||
        init.redirect !== "error"
      )
        throw new Error("Unexpected mocked alert transport");
      const headers = new Headers(init.headers),
        body = String(init.body),
        payload = JSON.parse(body);
      if (
        headers.get("x-shahoo-event-id") !== payload.id ||
        headers.get("x-shahoo-signature") !==
          "v1=" +
            createHmac("sha256", deliveryEnv.SHAHOO_OPS_ALERT_WEBHOOK_KEY)
              .update(headers.get("x-shahoo-timestamp") + "." + body)
              .digest("hex") ||
        body.includes("synthetic-private") ||
        body.includes("ci-retry-code") ||
        body.includes("ci-reversal-code")
      )
        throw new Error("Alert signature/identity/privacy invariant failed");
      deliveryCalls.push(payload.id);
      return new Response(null, { status: 204 });
    };
    const dispatchRace = await Promise.all(
      Array.from({ length: 4 }, () =>
        deliverReconciliationAlerts(appDb, { env: deliveryEnv, fetcher: deliveryFetch }),
      ),
    );
    const deliveredRows = (
      await appPool.query("SELECT state,attempt_count FROM notification_deliveries")
    ).rows;
    const notices = (
      await appPool.query("SELECT body FROM notifications WHERE channel='ops_webhook'")
    ).rows;
    if (
      dispatchRace.reduce((sum, r) => sum + r.acknowledged, 0) !== 3 ||
      deliveryCalls.length !== 3 ||
      new Set(deliveryCalls).size !== 3 ||
      deliveredRows.length !== 3 ||
      deliveredRows.some((r) => r.state !== "delivered" || r.attempt_count !== 1) ||
      notices.length !== 3 ||
      JSON.stringify(notices).includes(deliveryEnv.SHAHOO_OPS_ALERT_WEBHOOK_KEY)
    )
      throw new Error("Concurrent operational delivery duplicated/lost an event or leaked its key");
    const dispatchReplay = await deliverReconciliationAlerts(appDb, {
      env: deliveryEnv,
      fetcher: deliveryFetch,
    });
    if (
      dispatchReplay.queued !== 0 ||
      dispatchReplay.acknowledged !== 0 ||
      deliveryCalls.length !== 3
    )
      throw new Error("Acknowledged operational events were delivered again");
    console.log(
      "[postgres-ops-delivery] PASS — four independent workers delivered three unique signed minimal events once in this controlled transport and replay sent none; no real receiver/receipt claim",
    );
    const otpNow = Date.now();
    await appPool.query(
      "INSERT INTO otp_request_buckets(scope,subject_hash,window_started_at,hits) VALUES ('otp_send_day','all',$1,0),('otp_send_burst','all',$1,$2)",
      [new Date(otpNow), OTP_SEND_BURST_MAX - 1],
    );
    const sendRace = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        reserveOtpSend(appDb, {
          mobileHash: `ci-otp-mobile-${i}`,
          ipHash: `ci-otp-ip-${i}`,
          now: otpNow,
        }),
      ),
    );
    if (sendRace.filter((x) => x.ok).length !== 1)
      throw new Error("Concurrent OTP reservations exceeded the shared budget");
    const otpCounters = await appPool.query(
      "SELECT scope,hits FROM otp_request_buckets WHERE subject_hash='all' ORDER BY scope",
    );
    if (
      otpCounters.rows.find((x) => x.scope === "otp_send_day")?.hits !== 1 ||
      otpCounters.rows.find((x) => x.scope === "otp_send_burst")?.hits !== OTP_SEND_BURST_MAX
    )
      throw new Error("OTP refusal consumed budget or exceeded the ceiling");
    const otpAlerts = await appPool.query(
      "SELECT count(*)::int AS count FROM audit_logs WHERE action='otp.send_budget_alert'",
    );
    if (otpAlerts.rows[0].count !== 1)
      throw new Error("Concurrent OTP cap alert was lost or duplicated");
    console.log(
      "[postgres-otp-budget] PASS — independent connections and rotating identities admitted one final reservation; refused requests consumed no budget and one redacted cap alert was recorded",
    );
    const policyKeys = ["SHAHOO_GUEST_CHECKOUT_MODE", "SHAHOO_GUEST_HOLD_MINUTES"];
    const priorPolicy = policyKeys.map((key) => process.env[key]);
    try {
      process.env.SHAHOO_GUEST_CHECKOUT_MODE = "guest";
      process.env.SHAHOO_GUEST_HOLD_MINUTES = "1";
      await appPool.query(`
        INSERT INTO products(id,category_id,slug,sku,name,status) VALUES('ci-scarce-product','ci-cat','ci-scarce','CI-SCARCE','Synthetic scarce product','published');
        INSERT INTO product_variants(id,product_id,sku,label,price_irr,status) VALUES('ci-scarce-var','ci-scarce-product','CI-SCARCE-V','Synthetic',100000,'active');
        INSERT INTO inventory(variant_id,on_hand,reserved,low_stock_threshold) VALUES('ci-scarce-var',2,0,0);
      `);
      for (let i = 0; i < 3; i++) {
        await appPool.query("INSERT INTO carts(id) VALUES($1)", [`ci-guest-${i}`]);
        await appPool.query(
          "INSERT INTO cart_items(id,cart_id,variant_id,quantity) VALUES($1,$2,'ci-scarce-var',1)",
          [`ci-guest-line-${i}`, `ci-guest-${i}`],
        );
        const allowed = await reserveGuestCheckout(appDb, {
          ip: `203.0.113.${40 + i}`,
          cartKey: `g:ci-guest-${i}`,
        });
        if (!allowed.ok) throw new Error("Fresh rotated guest identity was unexpectedly blocked");
      }
      const started = Date.now();
      const guestResults = await Promise.all(
        Array.from({ length: 3 }, (_, i) =>
          commitCheckout(
            appDb,
            { ...common, idempotencyKey: `ci-guest-order-${i}` },
            { id: `ci-guest-${i}`, customerId: null, buyerKey: `g:ci-guest-${i}` },
            null,
          ),
        ),
      );
      if (guestResults.filter((r) => r.ok).length !== 2)
        throw new Error("Guest scarcity race did not preserve the two-unit limit");
      const held = await appPool.query(
        "SELECT id,stock_hold_until FROM orders WHERE idempotency_key LIKE 'ci-guest-order-%'",
      );
      if (
        held.rowCount !== 2 ||
        held.rows.some(
          (r) => +r.stock_hold_until < started + 60000 || +r.stock_hold_until > Date.now() + 60000,
        )
      )
        throw new Error("Configured guest deadline was not persisted");
      const stock = await appPool.query(
        "SELECT on_hand,reserved FROM inventory WHERE variant_id='ci-scarce-var'",
      );
      if (stock.rows[0].on_hand !== 2 || stock.rows[0].reserved !== 2)
        throw new Error("Scarce guest stock inconsistent");
      process.env.SHAHOO_GUEST_CHECKOUT_MODE = "login-required";
      const blocked = await commitCheckout(
        appDb,
        { ...common, idempotencyKey: "ci-guest-blocked" },
        { id: "ci-guest-2", customerId: null, buyerKey: "g:ci-guest-2" },
        null,
      );
      if (blocked.ok) throw new Error("Login-required policy admitted a new guest order");
      const winner = guestResults.findIndex((r) => r.ok);
      const replay = await commitCheckout(
        appDb,
        { ...common, idempotencyKey: `ci-guest-order-${winner}` },
        { id: `ci-guest-${winner}`, customerId: null, buyerKey: `g:ci-guest-${winner}` },
        null,
      );
      if (!replay.ok || replay.orderId !== guestResults[winner].orderId)
        throw new Error("Policy change broke a bound replay");
      await appPool.query(
        "UPDATE orders SET stock_hold_until=NOW()-INTERVAL '1 second' WHERE id=ANY($1::text[])",
        [held.rows.map((r) => r.id)],
      );
      const released = await Promise.all([releaseExpiredHolds(appDb), releaseExpiredHolds(appDb)]);
      const releasedStock = await appPool.query(
        "SELECT on_hand,reserved FROM inventory WHERE variant_id='ci-scarce-var'",
      );
      const releaseLogs = await appPool.query(
        "SELECT count(*)::int AS n FROM inventory_logs WHERE order_id=ANY($1::text[]) AND reason='release_expired'",
        [held.rows.map((r) => r.id)],
      );
      if (
        released.reduce((a, b) => a + b, 0) !== 2 ||
        releasedStock.rows[0].on_hand !== 2 ||
        releasedStock.rows[0].reserved !== 0 ||
        releaseLogs.rows[0].n !== 2
      )
        throw new Error("Guest expiry did not release each hold exactly once");
      console.log(
        "[postgres-guest-policy] PASS — rotated carts/networks can exhaust scarce inventory without oversell; opt-in minute deadlines, login guard, bound replay and concurrent exact-once release verified. Default policy remains unchanged.",
      );
    } finally {
      policyKeys.forEach((key, i) => {
        if (priorPolicy[i] === undefined) delete process.env[key];
        else process.env[key] = priorPolicy[i];
      });
    }
    const spendKeys = ["SHAHOO_SMS_ESTIMATED_SEND_IRR", "SHAHOO_SMS_RESERVATION_BUDGET_IRR"];
    const priorSpend = spendKeys.map((key) => process.env[key]);
    try {
      process.env.SHAHOO_SMS_ESTIMATED_SEND_IRR = "25";
      process.env.SHAHOO_SMS_RESERVATION_BUDGET_IRR = "100";
      const spendNow = Date.now();
      await appPool.query(
        "DELETE FROM otp_request_buckets WHERE scope IN ('otp_send_day','otp_send_burst','otp_send_spend_day')",
      );
      await appPool.query(
        "INSERT INTO otp_request_buckets(scope,subject_hash,window_started_at,hits) VALUES('otp_send_spend_day','all',$1,75)",
        [new Date(spendNow)],
      );
      const spendRace = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          reserveOtpSend(appDb, {
            mobileHash: `ci-spend-mobile-${i}`,
            ipHash: `ci-spend-ip-${i}`,
            now: spendNow,
          }),
        ),
      );
      if (spendRace.filter((r) => r.ok).length !== 1)
        throw new Error(
          "Concurrent estimated currency reservations exceeded the configured ceiling",
        );
      process.env.SHAHOO_SMS_ESTIMATED_SEND_IRR = "1";
      if (
        (
          await reserveOtpSend(appDb, {
            mobileHash: "ci-spend-price-change",
            ipHash: null,
            now: spendNow + 1,
          })
        ).ok
      )
        throw new Error("Lower estimate reinterpreted already-reserved currency");
      const spendRows = await appPool.query(
        "SELECT scope,hits FROM otp_request_buckets WHERE subject_hash='all' AND scope IN ('otp_send_day','otp_send_burst','otp_send_spend_day')",
      );
      const byScope = Object.fromEntries(spendRows.rows.map((r) => [r.scope, r.hits]));
      if (
        byScope.otp_send_spend_day !== 100 ||
        byScope.otp_send_day !== 1 ||
        byScope.otp_send_burst !== 1
      )
        throw new Error("Refused estimated-currency attempts consumed shared budgets");
      const spendAlerts = await appPool.query(
        "SELECT count(*)::int AS n FROM audit_logs WHERE action='otp.send_budget_alert' AND metadata->>'scope'='otp_send_spend_day'",
      );
      if (spendAlerts.rows[0].n !== 2)
        throw new Error("Estimated-currency warning/cap crossings were lost or duplicated");
      console.log(
        "[postgres-sms-estimate] PASS — four independent writers reserved one remaining estimated allowance; price decrease preserved prior IRR, refusals consumed no message budget and warning/cap signals occurred once each. No real SMS/billing claim.",
      );
    } finally {
      spendKeys.forEach((key, i) => {
        if (priorSpend[i] === undefined) delete process.env[key];
        else process.env[key] = priorSpend[i];
      });
    }
    let healthQueries = 0;
    let slowHealth = true;
    let healthOperation;
    const health = createHealthHandler(() => {
      healthQueries++;
      healthOperation = appPool.query(
        slowHealth ? "SELECT pg_sleep(3) /* shahoo-health-fixture */" : "SELECT 1 AS alive",
      );
      return healthOperation;
    });
    const healthRequest = () => ({
      request: new Request("http://127.0.0.1/api/health?type=ready"),
    });
    const healthResults = await Promise.all(
      Array.from({ length: 20 }, () => health(healthRequest())),
    );
    if (healthQueries !== 1 || healthResults.some((r) => r.status !== 503))
      throw new Error("Concurrent real-PG readiness did not coalesce/fail closed at its deadline");
    const stillRunning = await appPool.query(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND query=$1 AND state='active'",
      ["SELECT pg_sleep(3) /* shahoo-health-fixture */"],
    );
    if (stillRunning.rows[0].n !== 1)
      throw new Error("Expected the timed-out readiness query to remain accounted for");
    await Promise.all(Array.from({ length: 20 }, () => health(healthRequest())));
    if (healthQueries !== 1) throw new Error("HTTP readiness timeout spawned orphan DB queries");
    await healthOperation;
    // Let the handler observe the completed operation before requesting a fresh sample.
    await new Promise((resolve) => setImmediate(resolve));
    slowHealth = false;
    const recoveredHealth = await health(healthRequest());
    if (
      healthQueries !== 2 ||
      recoveredHealth.status !== 200 ||
      (await recoveredHealth.json()).db !== "connected"
    )
      throw new Error("Readiness did not perform a fresh DB probe after recovery");
    console.log(
      "[postgres-readiness] PASS — twenty callers shared one real slow query; timed-out responses retained its slot, another twenty spawned none, and a fresh probe recovered.",
    );
    console.log(
      "[postgres-app-order-transition] PASS — concurrent cancellation requests committed one transition, one stock release, one event, one audit and one notice",
    );
    console.log(
      "[postgres-app-payment-capture] PASS — two concurrent verified captures for an expired order recovered stock and committed one payment, one stock decrement, one paid event and one audit",
    );
    console.log(
      "[postgres-app-hold-release] PASS — two concurrent workers released one expired unpaid order exactly once; reserved stock, order event and audit stayed consistent",
    );
    console.log(
      "[postgres-app-checkout] PASS — real commitCheckout with two independent customer carts competing for two units: one order committed, one rejected, stock reservation remained exactly 2, no oversell",
    );
  } finally {
    await appPool.end();
  }

  await first.query(
    "CREATE TABLE shahoo_ci_inventory_probe (id integer PRIMARY KEY, available integer NOT NULL CHECK (available >= 0))",
  );
  await first.query("INSERT INTO shahoo_ci_inventory_probe (id, available) VALUES (1, 1)");

  await first.query("BEGIN");
  const locked = await first.query(
    "SELECT available FROM shahoo_ci_inventory_probe WHERE id = 1 FOR UPDATE",
  );
  if (locked.rows[0]?.available !== 1) throw new Error("Unexpected initial inventory value");
  await second.query("BEGIN");
  const secondLock = second.query(
    "SELECT available FROM shahoo_ci_inventory_probe WHERE id = 1 FOR UPDATE",
  );
  const waitState = await Promise.race([
    secondLock.then(() => "resolved"),
    delay(150).then(() => "blocked"),
  ]);
  if (waitState !== "blocked") {
    await secondLock;
    throw new Error("Second PostgreSQL connection did not wait on the first row lock");
  }
  const firstUpdate = await first.query(
    "UPDATE shahoo_ci_inventory_probe SET available = available - 1 WHERE id = 1 AND available >= 1",
  );
  if (firstUpdate.rowCount !== 1)
    throw new Error("First checkout simulation did not reserve stock");
  await first.query("COMMIT");
  const secondLocked = await secondLock;
  const secondAvailable = secondLocked.rows[0]?.available;
  const secondUpdate = await second.query(
    "UPDATE shahoo_ci_inventory_probe SET available = available - 1 WHERE id = 1 AND available >= 1",
  );
  await second.query("ROLLBACK");
  if (secondAvailable !== 0 || secondUpdate.rowCount !== 0)
    throw new Error("Concurrent checkout simulation allowed overselling");

  await Promise.all([first.end(), second.end()]);
  first = undefined;
  second = undefined;

  sourcePool = new pg.Pool({ connectionString: sourceUrl.toString(), max: 1 });
  const sourceResult = await sourcePool.query(
    "SELECT (SELECT count(*)::int FROM _migrations) AS migration_count, " +
      "(SELECT available FROM shahoo_ci_inventory_probe WHERE id = 1) AS available, " +
      "(SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS public_index_count",
  );
  if (sourceResult.rows[0].migration_count < 1 || sourceResult.rows[0].available !== 0) {
    throw new Error("Scratch database does not contain expected migration and concurrency results");
  }
  await sourcePool.end();
  sourcePool = undefined;

  await execFileAsync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "host",
      "-e",
      "PGHOST",
      "-e",
      "PGPORT",
      "-e",
      "PGUSER",
      "-e",
      "PGPASSWORD",
      "-e",
      "PGDATABASE",
      "-v",
      workDir + ":/backup",
      "postgres:16",
      "pg_dump",
      "--format=custom",
      "--no-owner",
      "--no-acl",
      "--file",
      "/backup/shahoo-ci.dump",
      "--dbname",
      sourceDb,
    ],
    { env: clientEnv(sourceDb), timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
  );

  await admin.query("CREATE DATABASE " + quoteIdent(restoreDb) + " TEMPLATE template0");
  createdRestore = true;
  await execFileAsync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "host",
      "-e",
      "PGHOST",
      "-e",
      "PGPORT",
      "-e",
      "PGUSER",
      "-e",
      "PGPASSWORD",
      "-e",
      "PGDATABASE",
      "-v",
      workDir + ":/backup",
      "postgres:16",
      "pg_restore",
      "--exit-on-error",
      "--no-owner",
      "--no-acl",
      "--dbname",
      restoreDb,
      "/backup/shahoo-ci.dump",
    ],
    { env: clientEnv(restoreDb), timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
  );

  restorePool = new pg.Pool({ connectionString: restoreUrl.toString(), max: 1 });
  const restored = await restorePool.query(
    "SELECT (SELECT count(*)::int FROM _migrations) AS migration_count, " +
      "(SELECT available FROM shahoo_ci_inventory_probe WHERE id = 1) AS available, " +
      "(SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS public_index_count",
  );
  if (
    restored.rows[0].migration_count !== sourceResult.rows[0].migration_count ||
    restored.rows[0].available !== 0 ||
    restored.rows[0].public_index_count !== sourceResult.rows[0].public_index_count
  ) {
    throw new Error("Restored database verification did not match the source");
  }
  console.log(
    "[postgres-deep-check] PASS — independent row-lock contention prevented overselling; " +
      "pg_dump/pg_restore preserved " +
      restored.rows[0].migration_count +
      " migrations plus schema/index/data probes",
  );
}

try {
  await main();
} finally {
  await Promise.allSettled([first?.end(), second?.end(), sourcePool?.end(), restorePool?.end()]);
  try {
    await admin.end();
  } catch {
    /* May not have connected. */
  }
  try {
    const cleanup = new pg.Client({
      connectionString: adminUrl.toString(),
      connectionTimeoutMillis: 5_000,
    });
    await cleanup.connect();
    if (createdSource) {
      await cleanup.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        [sourceDb],
      );
      await cleanup.query("DROP DATABASE IF EXISTS " + quoteIdent(sourceDb));
    }
    if (createdRestore) {
      await cleanup.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        [restoreDb],
      );
      await cleanup.query("DROP DATABASE IF EXISTS " + quoteIdent(restoreDb));
    }
    await cleanup.end();
  } catch (error) {
    console.error(
      "[postgres-deep-check] cleanup failed; CI service is disposable:",
      error?.message || error,
    );
    process.exitCode = 1;
  }
  await rm(workDir, { recursive: true, force: true });
}
