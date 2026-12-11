import type { OtpBucket, OtpBucketDecision } from "../../lib/otp-bucket.ts";

export const SMS_RESERVATION_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_COUNTER = 2_147_483_647; // Existing PostgreSQL integer bucket column.
export type SmsSpendPolicy = { unitIrr: number; limitIrr: number };

/** null means no opt-in; false means an explicitly invalid policy (fail closed). */
export function smsSpendPolicy(
  env: Record<string, string | undefined> = process.env,
): SmsSpendPolicy | null | false {
  const unit = env.SHAHOO_SMS_ESTIMATED_SEND_IRR?.trim() || "";
  const limit = env.SHAHOO_SMS_RESERVATION_BUDGET_IRR?.trim() || "";
  if (!unit && !limit) return null;
  const integer = (text: string) =>
    /^[0-9]{1,10}$/.test(text) &&
    Number.isSafeInteger(Number(text)) &&
    Number(text) > 0 &&
    Number(text) <= MAX_COUNTER;
  if (!integer(unit) || !integer(limit) || Number(unit) > Number(limit)) return false;
  return { unitIrr: Number(unit), limitIrr: Number(limit) };
}

/** Reserve estimated IRR, not a confirmed provider charge. Never reinterpret old hits at a new price. */
export function nextSmsReservation(
  now: number,
  current: OtpBucket | null,
  policy: SmsSpendPolicy,
): OtpBucketDecision & { warningCrossed?: boolean; capCrossed?: boolean } {
  if (
    ![policy.unitIrr, policy.limitIrr].every(
      (n) => Number.isInteger(n) && n > 0 && n <= MAX_COUNTER,
    ) ||
    policy.unitIrr > policy.limitIrr
  ) {
    return { ok: false, reason: "window", retryAfterSec: SMS_RESERVATION_WINDOW_MS / 1000 };
  }
  if (
    current &&
    (!Number.isInteger(current.hits) ||
      current.hits < 0 ||
      !Number.isFinite(current.windowStartedAt))
  ) {
    return { ok: false, reason: "window", retryAfterSec: SMS_RESERVATION_WINDOW_MS / 1000 };
  }
  const expired = !current || now - current.windowStartedAt >= SMS_RESERVATION_WINDOW_MS;
  const started = expired ? now : current.windowStartedAt;
  const before = expired ? 0 : current.hits;
  if (before > policy.limitIrr - policy.unitIrr) {
    return {
      ok: false,
      reason: "window",
      retryAfterSec: Math.max(1, Math.ceil((SMS_RESERVATION_WINDOW_MS - (now - started)) / 1000)),
    };
  }
  const hits = before + policy.unitIrr;
  const warning = Math.ceil((policy.limitIrr * 4) / 5);
  return {
    ok: true,
    next: { hits, windowStartedAt: started, lastRequestAt: now },
    warningCrossed: before < warning && hits >= warning,
    capCrossed: before < policy.limitIrr && hits === policy.limitIrr,
  };
}
