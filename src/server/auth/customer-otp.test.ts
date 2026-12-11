import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { before } from "node:test";
import { fileURLToPath } from "node:url";
import { requestHandler } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import {
  auditLogs,
  customerSessions,
  customers,
  notifications,
  otpChallenges,
  otpRequestBuckets,
} from "../db/schema.ts";
import { ensureSeed } from "../db/seed.ts";
import { requestCustomerOtp, verifyCustomerOtp } from "./customer.ts";
import { hashSecret } from "./crypto.ts";
import {
  ipNetworkKey,
  OTP_NET_MAX,
  OTP_NEW_MOBILE_SHARE,
  OTP_SEND_BURST_MAX,
  OTP_SEND_BURST_MS,
  OTP_SEND_DAY_MAX,
  OTP_SEND_DAY_MS,
  otpSendLimits,
  reserveOtpSend,
  reserveOtpVerifyAttempt,
} from "./otp-limit.ts";
import { LOGIN_PURPOSE, OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS } from "./policy.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
let db: Awaited<ReturnType<typeof getDb>>;
let pg: Awaited<ReturnType<typeof getPglite>>;

before(async () => {
  pg = await getPglite();
  for (const name of readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  }
  db = await getDb();
  await ensureSeed();
});

async function redeem(mobile: string, code: string) {
  let result!: Awaited<ReturnType<typeof verifyCustomerOtp>>;
  const handler = requestHandler(async () => {
    result = await verifyCustomerOtp(mobile, code);
    return new Response("ok");
  });
  const response = await handler(new Request("https://shahoo.test/login"), {});
  return { result, cookie: response.headers.get("set-cookie") };
}

async function customer(id: string, mobile: string) {
  await db.insert(customers).values({ id, mobile, fullName: "OTP test", status: "active" });
}

async function challenge(id: string, mobile: string, code: string, createdAt: Date, attempts = 0) {
  await db.insert(otpChallenges).values({
    id,
    mobile,
    purpose: LOGIN_PURPOSE,
    codeHash: hashSecret(code),
    attempts,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + OTP_TTL_MS),
  });
}

// These tests force interleavings after the database has reserved attempts.
// PGlite uses one connection: this tests the application race, not real PostgreSQL concurrency.
function interceptAttempts(onReserved: () => Promise<void>) {
  const original = pg.query;
  pg.query = (async (
    text: string,
    params?: unknown[],
    options?: Parameters<typeof pg.query>[2],
  ) => {
    const result = await original.call(pg, text, params, options);
    if (/^update "otp_challenges" set "attempts"/i.test(text) && result.rows.length > 0)
      await onReserved();
    return result;
  }) as typeof pg.query;
  return () => {
    pg.query = original;
  };
}

test("concurrent redemption of one OTP creates only one session", { timeout: 15_000 }, async () => {
  const mobile = "09120000111";
  await customer("otp-race-customer", mobile);
  await challenge("otp-race-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  await challenge("otp-race-new", mobile, "123455", new Date());
  let reservations = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const restore = interceptAttempts(async () => {
    reservations += 1;
    if (reservations === 2) release();
    await gate;
  });
  let results: Awaited<ReturnType<typeof redeem>>[];
  try {
    results = await Promise.all([redeem(mobile, "123455"), redeem(mobile, "123455")]);
  } finally {
    restore();
    release();
  }
  assert.equal(reservations, 2, "both requests must reserve an attempt before either consumes");
  assert.equal(results.filter(({ result }) => result.ok).length, 1);
  assert.equal(results.filter(({ cookie }) => cookie?.includes("shahoo_customer=")).length, 1);
  assert.equal(
    (
      await db
        .select()
        .from(customerSessions)
        .where(eq(customerSessions.customerId, "otp-race-customer"))
    ).length,
    1,
  );
  assert.equal(
    (await db.select().from(auditLogs).where(eq(auditLogs.action, "customer.login"))).filter(
      (row) => row.actorId === "otp-race-customer",
    ).length,
    1,
  );
  const rows = await db.select().from(otpChallenges).where(eq(otpChallenges.mobile, mobile));
  assert.equal(
    rows.every((row) => row.consumedAt !== null),
    true,
    "success retains the existing bulk invalidation",
  );
  const replay = await redeem(mobile, "123455");
  assert.equal(replay.result.ok, false);
  assert.equal(replay.cookie, null);
  assert.equal(
    (
      await db
        .select()
        .from(customerSessions)
        .where(eq(customerSessions.customerId, "otp-race-customer"))
    ).length,
    1,
  );
});

test("a different consumed row is not evidence that the checked OTP was consumed", async () => {
  const mobile = "09120000112";
  await customer("otp-stale-customer", mobile);
  await challenge("otp-stale-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  await challenge("otp-stale-new", mobile, "123455", new Date());
  let reservations = 0;
  const restore = interceptAttempts(async () => {
    reservations += 1;
    await db
      .update(otpChallenges)
      .set({ consumedAt: new Date() })
      .where(eq(otpChallenges.id, "otp-stale-new"));
  });
  let result: Awaited<ReturnType<typeof redeem>>;
  try {
    result = await redeem(mobile, "123455");
  } finally {
    restore();
  }
  assert.equal(reservations, 1);
  assert.equal(result.result.ok, false);
  assert.equal(result.cookie, null);
  assert.equal(
    (
      await db
        .select()
        .from(customerSessions)
        .where(eq(customerSessions.customerId, "otp-stale-customer"))
    ).length,
    0,
  );
});

test("issuing a new OTP atomically invalidates the previous challenge", async () => {
  const mobile = "09120000115";
  await customer("otp-latest-customer", mobile);
  await challenge("otp-latest-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    ECHO_OTP: process.env.ECHO_OTP,
    SMS_MODE: process.env.SMS_MODE,
  };
  process.env.NODE_ENV = "development";
  process.env.ECHO_OTP = "1";
  process.env.SMS_MODE = "disabled";
  try {
    const issued = await requestCustomerOtp(mobile);
    assert.equal(issued.ok, true);
    if (!issued.ok) return;
    assert.match(issued.previewCode ?? "", /^\d{6}$/);
    assert.equal((await redeem(mobile, "111111")).result.ok, false);
    assert.equal((await redeem(mobile, issued.previewCode!)).result.ok, true);
  } finally {
    if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.NODE_ENV;
    if (previous.ECHO_OTP === undefined) delete process.env.ECHO_OTP;
    else process.env.ECHO_OTP = previous.ECHO_OTP;
    if (previous.SMS_MODE === undefined) delete process.env.SMS_MODE;
    else process.env.SMS_MODE = previous.SMS_MODE;
  }
});

test("the correct code still succeeds on the last permitted attempt", async () => {
  const mobile = "09120000114";
  await customer("otp-last-customer", mobile);
  await challenge("otp-last", mobile, "123455", new Date(), OTP_MAX_ATTEMPTS - 1);
  const result = await redeem(mobile, "123455");
  assert.equal(result.result.ok, true);
  const [row] = await db.select().from(otpChallenges).where(eq(otpChallenges.id, "otp-last"));
  assert.equal(row.attempts, OTP_MAX_ATTEMPTS);
  assert.notEqual(row.consumedAt, null);
});

test("an older challenge cannot reappear after the newest challenge is exhausted", async () => {
  const mobile = "09120000113";
  await customer("otp-fallback-customer", mobile);
  await challenge(
    "otp-fallback-old",
    mobile,
    "111111",
    new Date(Date.now() - OTP_RESEND_MS - 1_000),
  );
  await challenge("otp-fallback-new", mobile, "123455", new Date(), OTP_MAX_ATTEMPTS - 1);
  const failed = await redeem(mobile, "999999");
  assert.equal(failed.result.ok, false);
  const older = await redeem(mobile, "111111");
  assert.equal(older.result.ok, false);
});

test("OTP verification throttle accumulates across separate challenge IDs", async () => {
  const mobileHash = "otp-verify-throttle-mobile-test";
  for (let i = 0; i < 12; i += 1) {
    const result = await reserveOtpVerifyAttempt(db, {
      mobileHash,
      ipHash: null,
      now: 1_800_000_000_000 + i,
    });
    assert.equal(result.ok, true);
  }
  const blocked = await reserveOtpVerifyAttempt(db, {
    mobileHash,
    ipHash: null,
    now: 1_800_000_000_100,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.retryAfterSec > 0);
});

async function resetSendBudgets(now: number, dayHits = 0, burstHits = 0) {
  await pg.exec("DELETE FROM otp_request_buckets WHERE scope IN ('otp_send_day','otp_send_burst')");
  await db.insert(otpRequestBuckets).values([
    { scope: "otp_send_day", subjectHash: "all", windowStartedAt: new Date(now), hits: dayHits },
    {
      scope: "otp_send_burst",
      subjectHash: "all",
      windowStartedAt: new Date(now),
      hits: burstHits,
    },
  ]);
}

test("rotating mobiles and IPs cannot exceed the shared burst budget; expiry permits a new reservation", async () => {
  const now = 1_900_000_000_000;
  await resetSendBudgets(now, 0, OTP_SEND_BURST_MAX - 2);
  for (let i = 0; i < 2; i += 1) {
    assert.equal(
      (
        await reserveOtpSend(db, {
          mobileHash: `rotate-mobile-${i}`,
          ipHash: `rotate-ip-${i}`,
          now,
        })
      ).ok,
      true,
    );
  }
  const blocked = await reserveOtpSend(db, {
    mobileHash: "rotate-mobile-next",
    ipHash: "rotate-ip-next",
    now,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.scope, "global");
  assert.equal(
    (
      await reserveOtpSend(db, {
        mobileHash: "rotate-mobile-next",
        ipHash: "rotate-ip-next",
        now: now + OTP_SEND_BURST_MS,
      })
    ).ok,
    true,
  );
});

test("daily send budget survives IP/mobile rotation, alerts once per crossing, and resets at expiry", async () => {
  const now = 1_910_000_000_000;
  await resetSendBudgets(now, OTP_SEND_DAY_MAX - 1);
  const before = (
    await db.select().from(auditLogs).where(eq(auditLogs.action, "otp.send_budget_alert"))
  ).length;
  assert.equal((await reserveOtpSend(db, { mobileHash: "day-last", ipHash: null, now })).ok, true);
  for (let i = 0; i < 3; i += 1)
    assert.equal(
      (
        await reserveOtpSend(db, {
          mobileHash: `day-refused-${i}`,
          ipHash: `day-ip-${i}`,
          now: now + OTP_SEND_BURST_MS,
        })
      ).ok,
      false,
    );
  const alerts = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, "otp.send_budget_alert"));
  assert.equal(alerts.length, before + 1);
  assert.ok(
    alerts.some(
      ({ metadata }) =>
        metadata?.scope === "otp_send_day" &&
        metadata.reservedAttempts === OTP_SEND_DAY_MAX &&
        metadata.limit === OTP_SEND_DAY_MAX &&
        Object.keys(metadata).length === 3,
    ),
  );
  assert.equal(
    (
      await reserveOtpSend(db, {
        mobileHash: "day-after-expiry",
        ipHash: null,
        now: now + OTP_SEND_DAY_MS,
      })
    ).ok,
    true,
  );
});

test("mobile resend refusal does not consume shared budget and warning crossings are bounded", async () => {
  const now = 1_920_000_000_000;
  await resetSendBudgets(now, Math.floor(OTP_SEND_DAY_MAX * 0.8) - 1);
  const before = (
    await db.select().from(auditLogs).where(eq(auditLogs.action, "otp.send_budget_alert"))
  ).length;
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "resend-budget", ipHash: null, now })).ok,
    true,
  );
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "resend-budget", ipHash: null, now: now + 1 })).ok,
    false,
  );
  const [day] = await db
    .select()
    .from(otpRequestBuckets)
    .where(eq(otpRequestBuckets.scope, "otp_send_day"));
  assert.equal(day.hits, Math.floor(OTP_SEND_DAY_MAX * 0.8));
  assert.equal(
    (await db.select().from(auditLogs).where(eq(auditLogs.action, "otp.send_budget_alert"))).length,
    before + 1,
  );
});

test("T02: a flood of new mobiles cannot use the budget reserved for existing customers", async () => {
  const now = 1_930_000_000_000;
  await resetSendBudgets(now);
  const newDayMax = Math.floor(OTP_SEND_DAY_MAX * OTP_NEW_MOBILE_SHARE);
  await db.insert(otpRequestBuckets).values({
    scope: "otp_send_day",
    subjectHash: "new",
    windowStartedAt: new Date(now),
    hits: newDayMax - 1,
  });
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "lane-new-last", ipHash: null, now })).ok,
    true,
  );
  const flooded = await reserveOtpSend(db, {
    mobileHash: "lane-new-refused",
    ipHash: null,
    now: now + OTP_SEND_BURST_MS,
  });
  assert.equal(flooded.ok, false);
  if (!flooded.ok) assert.equal(flooded.scope, "global");
  const customerLogin = await reserveOtpSend(db, {
    mobileHash: "lane-known",
    ipHash: null,
    knownCustomer: true,
    now: now + OTP_SEND_BURST_MS,
  });
  assert.equal(customerLogin.ok, true);
  const [all] = await db
    .select()
    .from(otpRequestBuckets)
    .where(
      and(eq(otpRequestBuckets.scope, "otp_send_day"), eq(otpRequestBuckets.subjectHash, "all")),
    );
  assert.equal(all?.hits, 2);
});

test("T02: one network cannot rotate addresses past the per-network budget", async () => {
  const now = 1_940_000_000_000;
  await resetSendBudgets(now);
  await pg.exec("DELETE FROM otp_request_buckets WHERE scope = 'otp_net'");
  await db.insert(otpRequestBuckets).values({
    scope: "otp_net",
    subjectHash: "net-a",
    windowStartedAt: new Date(now),
    hits: OTP_NET_MAX - 1,
  });
  assert.equal(
    (
      await reserveOtpSend(db, {
        mobileHash: "net-mobile-1",
        ipHash: "net-ip-1",
        netHash: "net-a",
        now,
      })
    ).ok,
    true,
  );
  const blocked = await reserveOtpSend(db, {
    mobileHash: "net-mobile-2",
    ipHash: "net-ip-2",
    netHash: "net-a",
    now,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.scope, "ip");
  assert.equal(
    (
      await reserveOtpSend(db, {
        mobileHash: "net-mobile-3",
        ipHash: "net-ip-3",
        netHash: "net-b",
        now,
      })
    ).ok,
    true,
  );
});

test("T02: network keys and configurable send limits", () => {
  assert.equal(ipNetworkKey("192.168.10.77"), "v4:192.168.10");
  assert.equal(ipNetworkKey("::ffff:192.168.10.5"), "v4:192.168.10");
  assert.equal(ipNetworkKey("2001:db8:0:1::5"), ipNetworkKey("2001:0db8:0000:0001:ffff:1:2:3"));
  assert.notEqual(ipNetworkKey("2001:db8:0:1::5"), ipNetworkKey("2001:db8:0:2::5"));
  assert.deepEqual(otpSendLimits({}), { dayMax: OTP_SEND_DAY_MAX, burstMax: OTP_SEND_BURST_MAX });
  assert.deepEqual(otpSendLimits({ SHAHOO_OTP_DAY_MAX: "2000", SHAHOO_OTP_BURST_MAX: "200" }), {
    dayMax: 2000,
    burstMax: 200,
  });
  assert.deepEqual(otpSendLimits({ SHAHOO_OTP_DAY_MAX: "60", SHAHOO_OTP_BURST_MAX: "500" }), {
    dayMax: 60,
    burstMax: 60,
  });
  assert.deepEqual(otpSendLimits({ SHAHOO_OTP_DAY_MAX: "1", SHAHOO_OTP_BURST_MAX: "x" }), {
    dayMax: OTP_SEND_DAY_MAX,
    burstMax: OTP_SEND_BURST_MAX,
  });
});

test("non-preview request acknowledgements match for new, active and blocked accounts without disclosing delivery", async () => {
  await resetSendBudgets(Date.now());
  await customer("otp-ack-active", "09120000181");
  await customer("otp-ack-blocked", "09120000182");
  await db
    .update(customers)
    .set({ status: "suspended" })
    .where(eq(customers.id, "otp-ack-blocked"));
  const keys = ["NODE_ENV", "SMS_PROVIDER", "SMS_MODE", "ECHO_OTP", "ALLOW_MOCK_SMS"] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Outbound networking forbidden by OTP test");
  };
  Object.assign(process.env, {
    NODE_ENV: "test",
    SMS_PROVIDER: "mock",
    SMS_MODE: "sandbox",
    ECHO_OTP: "0",
    ALLOW_MOCK_SMS: "1",
  });
  try {
    const active = await requestCustomerOtp("09120000181");
    const fresh = await requestCustomerOtp("09120000183");
    const count = (await db.select().from(notifications)).length;
    const blocked = await requestCustomerOtp("09120000182");
    assert.equal(active.ok, true);
    assert.deepEqual(active, fresh);
    assert.deepEqual(active, blocked);
    assert.equal(active.ok && active.sms, "accepted");
    assert.equal("previewCode" in active, false);
    assert.equal((await db.select().from(notifications)).length, count);
    assert.equal(
      (await db.select().from(otpChallenges).where(eq(otpChallenges.mobile, "09120000182"))).length,
      0,
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("verification IP limit survives mobile/challenge rotation without consuming refused mobile attempts", async () => {
  const now = 1_930_000_000_000;
  const ipHash = "verify-rotating-mobile-ip";
  await db.insert(otpRequestBuckets).values({
    scope: "otp_verify_ip",
    subjectHash: ipHash,
    windowStartedAt: new Date(now),
    hits: 59,
  });
  assert.equal(
    (await reserveOtpVerifyAttempt(db, { mobileHash: "verify-ip-last", ipHash, now })).ok,
    true,
  );
  const refused = await reserveOtpVerifyAttempt(db, {
    mobileHash: "verify-ip-new-mobile",
    ipHash,
    now,
  });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.scope, "ip");
  const [mobile] = await db
    .select()
    .from(otpRequestBuckets)
    .where(eq(otpRequestBuckets.subjectHash, "verify-ip-new-mobile"));
  assert.equal(mobile.hits, 0);
  assert.equal(
    (
      await reserveOtpVerifyAttempt(db, {
        mobileHash: "verify-ip-new-mobile",
        ipHash,
        now: now + 30 * 60 * 1000,
      })
    ).ok,
    true,
  );
});

function estimatedBudget(t: test.TestContext, unit: string, limit: string) {
  const keys = ["SHAHOO_SMS_ESTIMATED_SEND_IRR", "SHAHOO_SMS_RESERVATION_BUDGET_IRR"] as const;
  const before = keys.map((key) => process.env[key]);
  process.env[keys[0]] = unit;
  process.env[keys[1]] = limit;
  t.after(() =>
    keys.forEach((key, i) => {
      if (before[i] === undefined) delete process.env[key];
      else process.env[key] = before[i];
    }),
  );
}

async function estimatedReserved() {
  const [row] = await db
    .select()
    .from(otpRequestBuckets)
    .where(eq(otpRequestBuckets.scope, "otp_send_spend_day"));
  return row?.hits ?? 0;
}

test("explicit malformed estimated SMS policy refuses before any bucket or provider side effect", async (t) => {
  estimatedBudget(t, "1", "");
  const before = await db.select().from(otpRequestBuckets);
  const denied = await reserveOtpSend(db, {
    mobileHash: "budget-invalid",
    ipHash: "budget-invalid-ip",
    now: Date.now(),
  });
  assert.equal(denied.ok, false);
  assert.deepEqual(await db.select().from(otpRequestBuckets), before);
});

test("weighted estimated budget survives identity/price rotation, refuses excess atomically and resets", async (t) => {
  estimatedBudget(t, "60", "100");
  const now = 1_940_000_000_000;
  await resetSendBudgets(now);
  await pg.exec("DELETE FROM otp_request_buckets WHERE scope='otp_send_spend_day'");
  const alertsBefore = (await db.select().from(auditLogs)).length;
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "cost-a", ipHash: "cost-ip-a", now })).ok,
    true,
  );
  process.env.SHAHOO_SMS_ESTIMATED_SEND_IRR = "40";
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "cost-b", ipHash: "cost-ip-b", now: now + 1 })).ok,
    true,
  );
  assert.equal(await estimatedReserved(), 100);
  process.env.SHAHOO_SMS_ESTIMATED_SEND_IRR = "1";
  const before = await db.select().from(otpRequestBuckets);
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "cost-c", ipHash: "cost-ip-c", now: now + 2 })).ok,
    false,
  );
  assert.deepEqual(await db.select().from(otpRequestBuckets), before);
  const costAlerts = (await db.select().from(auditLogs))
    .slice(alertsBefore)
    .filter((row) => row.metadata?.scope === "otp_send_spend_day");
  assert.equal(costAlerts.length, 2);
  assert.deepEqual(costAlerts.map((row) => row.metadata?.threshold).sort(), ["cap", "warning"]);
  assert.ok(
    costAlerts.every(
      (row) =>
        Object.keys(row.metadata!).sort().join(",") ===
        "limitIrr,reservedEstimatedIrr,scope,threshold",
    ),
  );
  assert.equal(
    (
      await reserveOtpSend(db, {
        mobileHash: "cost-reset",
        ipHash: null,
        now: now + OTP_SEND_DAY_MS,
      })
    ).ok,
    true,
  );
  assert.equal(await estimatedReserved(), 1);
});

test("mobile resend refusal consumes neither estimated IRR nor shared message budgets or alerts", async (t) => {
  estimatedBudget(t, "60", "100");
  const now = 1_950_000_000_000;
  await resetSendBudgets(now);
  await pg.exec("DELETE FROM otp_request_buckets WHERE scope='otp_send_spend_day'");
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "cost-resend", ipHash: null, now })).ok,
    true,
  );
  process.env.SHAHOO_SMS_ESTIMATED_SEND_IRR = "30";
  const before = await db.select().from(otpRequestBuckets);
  const alerts = (await db.select().from(auditLogs)).length;
  assert.equal(
    (await reserveOtpSend(db, { mobileHash: "cost-resend", ipHash: null, now: now + 1 })).ok,
    false,
  );
  assert.deepEqual(await db.select().from(otpRequestBuckets), before);
  assert.equal((await db.select().from(auditLogs)).length, alerts);
});

test("unknown synthetic SMS delivery retains its estimated reservation and prevents an over-budget send", async (t) => {
  estimatedBudget(t, "60", "100");
  await resetSendBudgets(Date.now());
  await pg.exec("DELETE FROM otp_request_buckets WHERE scope='otp_send_spend_day'");
  const keys = [
    "NODE_ENV",
    "SMS_PROVIDER",
    "SMS_MODE",
    "SMS_LIVE",
    "SMS_IR_API_KEY",
    "SMS_IR_OTP_TEMPLATE_ID",
    "ECHO_OTP",
  ] as const;
  const previous = keys.map((key) => process.env[key]);
  const originalFetch = globalThis.fetch;
  let intercepted = 0;
  globalThis.fetch = async () => {
    intercepted++;
    throw new Error("synthetic delivery unknown; outbound networking forbidden");
  };
  Object.assign(process.env, {
    NODE_ENV: "production",
    SMS_PROVIDER: "smsir",
    SMS_MODE: "live",
    SMS_LIVE: "1",
    SMS_IR_API_KEY: "synthetic_sms_test_only",
    SMS_IR_OTP_TEMPLATE_ID: "123",
    ECHO_OTP: "0",
  });
  try {
    const first = await requestCustomerOtp("09120000471");
    assert.equal(first.ok, true);
    assert.equal("previewCode" in first, false);
    assert.equal(await estimatedReserved(), 60);
    assert.equal(intercepted, 1);
    const denied = await requestCustomerOtp("09120000472");
    assert.equal(denied.ok, false);
    assert.equal(await estimatedReserved(), 60);
    assert.equal(intercepted, 1);
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
  }
});
