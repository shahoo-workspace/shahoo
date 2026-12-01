/** 6 digits: at most 12 verification attempts per mobile per 30 minutes (see otp-limit.ts) bounds a blind guess to 12/10^6. */
export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 2 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_WINDOW_MS = 15 * 60 * 1000;
export const OTP_MAX_IN_WINDOW = 5;
/** Per-mobile ceiling across a rolling day, independent of the 15-minute window. */
export const OTP_MOBILE_DAY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const OTP_MOBILE_DAY_MAX = 10;
/** Global SMS cost ceiling per hour. Override with OTP_GLOBAL_HOURLY_MAX (integer 1-100000). */
export const OTP_GLOBAL_WINDOW_MS = 60 * 60 * 1000;
export const OTP_GLOBAL_HOURLY_MAX_DEFAULT = 300;

export function otpGlobalHourlyMax(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.OTP_GLOBAL_HOURLY_MAX?.trim();
  if (!raw || !/^\d{1,6}$/.test(raw)) return OTP_GLOBAL_HOURLY_MAX_DEFAULT;
  const value = Number(raw);
  return value >= 1 && value <= 100_000 ? value : OTP_GLOBAL_HOURLY_MAX_DEFAULT;
}
export const CUSTOMER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
export const LOGIN_PURPOSE = "login";

export type OtpSendDecision =
  | { ok: true }
  | { ok: false; reason: "cooldown" | "window"; retryAfterSec: number };

export function decideOtpSend(nowMs: number, createdAtMs: number[]): OtpSendDecision {
  if (createdAtMs.length === 0) return { ok: true };
  const latest = Math.max(...createdAtMs);
  if (nowMs - latest < OTP_RESEND_MS) {
    return {
      ok: false,
      reason: "cooldown",
      retryAfterSec: Math.max(1, Math.ceil((OTP_RESEND_MS - (nowMs - latest)) / 1000)),
    };
  }
  const inWindow = createdAtMs.filter((stamp) => nowMs - stamp < OTP_WINDOW_MS);
  if (inWindow.length >= OTP_MAX_IN_WINDOW) {
    const oldest = Math.min(...inWindow);
    return {
      ok: false,
      reason: "window",
      retryAfterSec: Math.max(1, Math.ceil((OTP_WINDOW_MS - (nowMs - oldest)) / 1000)),
    };
  }
  return { ok: true };
}
