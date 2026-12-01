import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { before } from "node:test";
import { fileURLToPath } from "node:url";
import { requestHandler } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import { auditLogs, customerSessions, customers, notifications, otpChallenges, otpRequestBuckets } from "../db/schema.ts";
import { ensureSeed } from "../db/seed.ts";
import { requestCustomerOtp, verifyCustomerOtp } from "./customer.ts";
import { hashSecret } from "./crypto.ts";
import { reserveOtpSend, reserveOtpVerifyAttempt } from "./otp-limit.ts";
import { LOGIN_PURPOSE, OTP_MAX_ATTEMPTS, OTP_MOBILE_DAY_MAX, OTP_RESEND_MS, OTP_TTL_MS, OTP_WINDOW_MS } from "./policy.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
let db: Awaited<ReturnType<typeof getDb>>;
let pg: Awaited<ReturnType<typeof getPglite>>;

before(async () => {
  pg = await getPglite();
  for (const name of readdirSync(join(root, "migrations")).filter((name) => name.endsWith(".sql")).sort()) {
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
  pg.query = (async (text: string, params?: unknown[], options?: Parameters<typeof pg.query>[2]) => {
    const result = await original.call(pg, text, params, options);
    if (/^update "otp_challenges" set "attempts"/i.test(text) && result.rows.length > 0) await onReserved();
    return result;
  }) as typeof pg.query;
  return () => { pg.query = original; };
}

test("concurrent redemption of one OTP creates only one session", { timeout: 15_000 }, async () => {
  const mobile = "09120000111";
  await customer("otp-race-customer", mobile);
  await challenge("otp-race-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  await challenge("otp-race-new", mobile, "123456", new Date());
  let reservations = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const restore = interceptAttempts(async () => {
    reservations += 1;
    if (reservations === 2) release();
    await gate;
  });
  let results: Awaited<ReturnType<typeof redeem>>[];
  try {
    results = await Promise.all([redeem(mobile, "123456"), redeem(mobile, "123456")]);
  } finally {
    restore();
    release();
  }
  assert.equal(reservations, 2, "both requests must reserve an attempt before either consumes");
  assert.equal(results.filter(({ result }) => result.ok).length, 1);
  assert.equal(results.filter(({ cookie }) => cookie?.includes("shahoo_customer=")).length, 1);
  assert.equal((await db.select().from(customerSessions).where(eq(customerSessions.customerId, "otp-race-customer"))).length, 1);
  assert.equal((await db.select().from(auditLogs).where(eq(auditLogs.action, "customer.login"))).filter((row) => row.actorId === "otp-race-customer").length, 1);
  const rows = await db.select().from(otpChallenges).where(eq(otpChallenges.mobile, mobile));
  assert.equal(rows.every((row) => row.consumedAt !== null), true, "success retains the existing bulk invalidation");
  const replay = await redeem(mobile, "123456");
  assert.equal(replay.result.ok, false);
  assert.equal(replay.cookie, null);
  assert.equal((await db.select().from(customerSessions).where(eq(customerSessions.customerId, "otp-race-customer"))).length, 1);
});

test("a different consumed row is not evidence that the checked OTP was consumed", async () => {
  const mobile = "09120000112";
  await customer("otp-stale-customer", mobile);
  await challenge("otp-stale-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  await challenge("otp-stale-new", mobile, "123456", new Date());
  let reservations = 0;
  const restore = interceptAttempts(async () => {
    reservations += 1;
    await db.update(otpChallenges).set({ consumedAt: new Date() }).where(eq(otpChallenges.id, "otp-stale-new"));
  });
  let result: Awaited<ReturnType<typeof redeem>>;
  try {
    result = await redeem(mobile, "123456");
  } finally {
    restore();
  }
  assert.equal(reservations, 1);
  assert.equal(result.result.ok, false);
  assert.equal(result.cookie, null);
  assert.equal((await db.select().from(customerSessions).where(eq(customerSessions.customerId, "otp-stale-customer"))).length, 0);
});

test("issuing a new OTP atomically invalidates the previous challenge", async () => {
  const mobile = "09120000115";
  await customer("otp-latest-customer", mobile);
  await challenge("otp-latest-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  const previous = { NODE_ENV: process.env.NODE_ENV, ECHO_OTP: process.env.ECHO_OTP, SMS_MODE: process.env.SMS_MODE };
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
    if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.NODE_ENV;
    if (previous.ECHO_OTP === undefined) delete process.env.ECHO_OTP; else process.env.ECHO_OTP = previous.ECHO_OTP;
    if (previous.SMS_MODE === undefined) delete process.env.SMS_MODE; else process.env.SMS_MODE = previous.SMS_MODE;
  }
});

test("the correct code still succeeds on the last permitted attempt", async () => {
  const mobile = "09120000114";
  await customer("otp-last-customer", mobile);
  await challenge("otp-last", mobile, "123456", new Date(), OTP_MAX_ATTEMPTS - 1);
  const result = await redeem(mobile, "123456");
  assert.equal(result.result.ok, true);
  const [row] = await db.select().from(otpChallenges).where(eq(otpChallenges.id, "otp-last"));
  assert.equal(row.attempts, OTP_MAX_ATTEMPTS);
  assert.notEqual(row.consumedAt, null);
});

test("an older challenge cannot reappear after the newest challenge is exhausted", async () => {
  const mobile = "09120000113";
  await customer("otp-fallback-customer", mobile);
  await challenge("otp-fallback-old", mobile, "111111", new Date(Date.now() - OTP_RESEND_MS - 1_000));
  await challenge("otp-fallback-new", mobile, "123456", new Date(), OTP_MAX_ATTEMPTS - 1);
  const failed = await redeem(mobile, "999999");
  assert.equal(failed.result.ok, false);
  const older = await redeem(mobile, "111111");
  assert.equal(older.result.ok, false);
});


test("OTP verification throttle accumulates across separate challenge IDs", async () => {
  const mobileHash = "otp-verify-throttle-mobile-test";
  for (let i = 0; i < 12; i += 1) {
    const result = await reserveOtpVerifyAttempt(db, { mobileHash, ipHash: null, now: 1_800_000_000_000 + i });
    assert.equal(result.ok, true);
  }
  const blocked = await reserveOtpVerifyAttempt(db, { mobileHash, ipHash: null, now: 1_800_000_000_100 });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.retryAfterSec > 0);
});


async function withOtpEnv<T>(extra: Record<string, string>, run: () => Promise<T>): Promise<T> {
  const keys = ["NODE_ENV", "ECHO_OTP", "SMS_MODE", ...Object.keys(extra)];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  process.env.NODE_ENV = "development";
  process.env.ECHO_OTP = "1";
  process.env.SMS_MODE = "disabled";
  Object.assign(process.env, extra);
  try {
    return await run();
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
}

// PGlite is a single connection: the concurrent cases below exercise application logic and row-lock ordering,
// not real PostgreSQL contention (that stays with the disposable-PostgreSQL CI job).
test("concurrent send requests for one mobile reserve only one slot", async () => {
  const mobileHash = "otp-send-race-mobile";
  const now = 1_800_100_000_000;
  const results = await Promise.all(Array.from({ length: 8 }, () => reserveOtpSend(db, { mobileHash, ipHash: null, now, globalMax: 1000 })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.ok(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "cooldown"));
});

test("a per-mobile daily cap holds even when each 15-minute window is open", async () => {
  const mobileHash = "otp-send-day-mobile";
  const start = 1_800_200_000_000;
  const step = OTP_WINDOW_MS + 1_000; // the short window has expired, so only the daily budget can refuse
  let reached = 0;
  for (let i = 0; i < OTP_MOBILE_DAY_MAX; i += 1) {
    const result = await reserveOtpSend(db, { mobileHash, ipHash: null, now: start + i * step, globalMax: 1000 });
    assert.equal(result.ok, true, `send ${i + 1}`);
    if (result.capReached === "mobile_day") reached += 1;
  }
  assert.equal(reached, 1, "the last permitted send raises the cap signal exactly once");
  const refused = await reserveOtpSend(db, { mobileHash, ipHash: null, now: start + OTP_MOBILE_DAY_MAX * step, globalMax: 1000 });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.scope, "mobile_day");
});

test("a refused send does not consume the IP or global budget", async () => {
  const now = 1_800_300_000_000;
  const first = await reserveOtpSend(db, { mobileHash: "otp-refund-mobile", ipHash: "otp-refund-ip", now, globalMax: 1000 });
  assert.equal(first.ok, true);
  const [ipBefore] = await db.select().from(otpRequestBuckets).where(eq(otpRequestBuckets.subjectHash, "otp-refund-ip"));
  const refused = await reserveOtpSend(db, { mobileHash: "otp-refund-mobile", ipHash: "otp-refund-ip", now: now + 1_000, globalMax: 1000 });
  assert.equal(refused.ok, false);
  const [ipAfter] = await db.select().from(otpRequestBuckets).where(eq(otpRequestBuckets.subjectHash, "otp-refund-ip"));
  assert.equal(ipAfter.hits, ipBefore.hits);
});

test("the global send ceiling stops pumping across many mobiles, raises one alert and sends no SMS", async () => {
  await db.delete(otpRequestBuckets).where(eq(otpRequestBuckets.scope, "otp_global"));
  const mobiles = ["09120001001", "09120001002", "09120001003", "09120001004"];
  const results = await withOtpEnv({ OTP_GLOBAL_HOURLY_MAX: "3" }, async () => {
    const out = [];
    for (const mobile of mobiles) out.push(await requestCustomerOtp(mobile));
    return out;
  });
  assert.deepEqual(results.map((r) => r.ok), [true, true, true, false]);
  const refused = results[3];
  if (!refused.ok) {
    assert.match(refused.message, /شلوغ/);
    assert.doesNotMatch(refused.message, /09120001004/);
  }
  const audits = await db.select().from(auditLogs);
  assert.equal(audits.filter((row) => row.action === "otp.send_cap_reached" && (row.metadata as { scope?: string }).scope === "global").length, 1);
  assert.equal(audits.filter((row) => row.action === "otp.send_refused_global_cap").length, 1);
  const challenges = await db.select().from(otpChallenges);
  assert.equal(challenges.some((row) => row.mobile === mobiles[3]), false, "a refused request creates no challenge");
  const notices = await db.select().from(notifications);
  assert.equal(notices.some((row) => JSON.stringify(row).includes("09120001004")), false);
});

test("blocked and deleted accounts get the same response shape as an unknown mobile", async () => {
  await db.delete(otpRequestBuckets).where(eq(otpRequestBuckets.scope, "otp_global"));
  await db.insert(customers).values({ id: "otp-blocked-customer", mobile: "09120002001", fullName: "blocked", status: "blocked" });
  await db.insert(customers).values({ id: "otp-deleted-customer", mobile: "09120002002", fullName: "deleted", status: "active", deletedAt: new Date() });
  const [blocked, deleted, unknown] = await withOtpEnv({}, async () => [
    await requestCustomerOtp("09120002001"),
    await requestCustomerOtp("09120002002"),
    await requestCustomerOtp("09120002003"),
  ]);
  for (const result of [blocked, deleted, unknown]) assert.equal(result.ok, true);
  const shape = (r: typeof blocked) => (r.ok ? { ok: r.ok, sms: r.sms, retry: r.retryAfterSec, ttl: r.expiresInSec } : null);
  assert.deepEqual(shape(blocked), shape(unknown));
  assert.deepEqual(shape(deleted), shape(unknown));
  assert.equal(JSON.stringify(blocked).includes("ممکن نیست"), false);
  const challenges = await db.select().from(otpChallenges);
  assert.equal(challenges.some((row) => row.mobile === "09120002001" || row.mobile === "09120002002"), false);
  assert.equal(challenges.some((row) => row.mobile === "09120002003"), true);
  const audits = await db.select().from(auditLogs);
  assert.equal(audits.filter((row) => row.action === "otp.suppressed_inactive_account").length, 2);
});

test("verification budgets are scoped per mobile and per IP and do not leak between subjects", async () => {
  const now = 1_800_400_000_000;
  for (let i = 0; i < 12; i += 1) assert.equal((await reserveOtpVerifyAttempt(db, { mobileHash: "otp-scope-a", ipHash: null, now: now + i })).ok, true);
  assert.equal((await reserveOtpVerifyAttempt(db, { mobileHash: "otp-scope-a", ipHash: null, now: now + 100 })).ok, false);
  assert.equal((await reserveOtpVerifyAttempt(db, { mobileHash: "otp-scope-b", ipHash: null, now: now + 100 })).ok, true, "another mobile is unaffected");
  const afterWindow = await reserveOtpVerifyAttempt(db, { mobileHash: "otp-scope-a", ipHash: null, now: now + 31 * 60 * 1000 });
  assert.equal(afterWindow.ok, true, "the budget resets after its window");
  for (let i = 0; i < 60; i += 1) assert.equal((await reserveOtpVerifyAttempt(db, { mobileHash: `otp-ip-m${i}`, ipHash: "otp-scope-ip", now: now + i })).ok, true);
  const ipBlocked = await reserveOtpVerifyAttempt(db, { mobileHash: "otp-ip-fresh", ipHash: "otp-scope-ip", now: now + 200 });
  assert.equal(ipBlocked.ok, false);
  if (!ipBlocked.ok) assert.equal(ipBlocked.scope, "ip");
});
