export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 2 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_WINDOW_MS = 15 * 60 * 1000;
export const OTP_MAX_IN_WINDOW = 5;
export const CUSTOMER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
/** Admin idle timeout: SHAHOO_ADMIN_IDLE_MINUTES (10..720, default 60). Never beyond ADMIN_SESSION_MS. */
export function adminIdleMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.SHAHOO_ADMIN_IDLE_MINUTES?.trim();
  const minutes = raw && /^\d{1,3}$/.test(raw) ? Number(raw) : 60;
  return (minutes >= 10 && minutes <= 720 ? minutes : 60) * 60 * 1000;
}
/** A live admin session's expiry is pushed forward at most this often. */
export const ADMIN_IDLE_EXTEND_EVERY_MS = 60 * 1000;
export const LOGIN_PURPOSE = "login";

export type OtpSendDecision =
  { ok: true } | { ok: false; reason: "cooldown" | "window"; retryAfterSec: number };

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
