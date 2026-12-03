import { and, eq } from "drizzle-orm";
import { nextOtpBucket, type OtpBucket, type OtpBucketDecision } from "@/lib/otp-bucket";
import type { AppDatabase } from "../db/client";
import { otpRequestBuckets } from "../db/schema";
import { writeAudit } from "./audit";
import { nextSmsReservation, smsSpendPolicy, SMS_RESERVATION_WINDOW_MS } from "./sms-budget";
import { OTP_MAX_IN_WINDOW, OTP_RESEND_MS, OTP_WINDOW_MS } from "./policy";

export const OTP_IP_WINDOW_MS = 30 * 60 * 1000;
export const OTP_IP_MAX = 20;

// Fixed, shared send-attempt ceilings also cover simultaneous IP/mobile rotation.
// These are message-count budgets, not a provider-confirmed currency allowance.
export const OTP_SEND_DAY_MS = SMS_RESERVATION_WINDOW_MS;
export const OTP_SEND_DAY_MAX = 500;
export const OTP_SEND_BURST_MS = 15 * 60 * 1000;
export const OTP_SEND_BURST_MAX = 50;

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function asBucket(row: { hits: number; windowStartedAt: Date | string; lastRequestAt: Date | string | null }): OtpBucket {
  return {
    hits: Number(row.hits),
    windowStartedAt: new Date(row.windowStartedAt).getTime(),
    lastRequestAt: row.lastRequestAt ? new Date(row.lastRequestAt).getTime() : null,
  };
}

async function lockBucket(tx: Tx, scope: string, subjectHash: string, now: number) {
  await tx
    .insert(otpRequestBuckets)
    .values({ scope, subjectHash, windowStartedAt: new Date(now), hits: 0, lastRequestAt: null })
    .onConflictDoNothing({ target: [otpRequestBuckets.scope, otpRequestBuckets.subjectHash] });
  const [row] = await tx
    .select()
    .from(otpRequestBuckets)
    .where(and(eq(otpRequestBuckets.scope, scope), eq(otpRequestBuckets.subjectHash, subjectHash)))
    .for("update");
  if (!row) throw new Error("otp bucket missing");
  return row;
}

async function saveBucket(tx: Tx, scope: string, subjectHash: string, next: OtpBucket) {
  await tx
    .update(otpRequestBuckets)
    .set({
      hits: next.hits,
      windowStartedAt: new Date(next.windowStartedAt),
      lastRequestAt: new Date(next.lastRequestAt ?? next.windowStartedAt),
    })
    .where(and(eq(otpRequestBuckets.scope, scope), eq(otpRequestBuckets.subjectHash, subjectHash)));
}

/** Lock optional estimated spend, day, burst, mobile, then IP consistently. Refusals consume no budget. */
export async function reserveOtpSend(
  db: AppDatabase,
  input: { mobileHash: string; ipHash: string | null; now: number },
): Promise<OtpBucketDecision & { scope?: "mobile" | "ip" | "global" }> {
  const spendPolicy = smsSpendPolicy(); // Snapshot once; clients cannot choose pricing/budget.
  if (spendPolicy === false) return { ok: false, reason: "window", retryAfterSec: 60, scope: "global" };
  return db.transaction(async (tx) => {
    const spend = spendPolicy
      ? nextSmsReservation(input.now, asBucket(await lockBucket(tx, "otp_send_spend_day", "all", input.now)), spendPolicy)
      : null;
    if (spend && !spend.ok) return { ...spend, scope: "global" };
    const budgets = [
      { scope: "otp_send_day", windowMs: OTP_SEND_DAY_MS, max: OTP_SEND_DAY_MAX },
      { scope: "otp_send_burst", windowMs: OTP_SEND_BURST_MS, max: OTP_SEND_BURST_MAX },
    ];
    const reserved: { scope: string; next: OtpBucket; max: number }[] = [];
    for (const budget of budgets) {
      const row = await lockBucket(tx, budget.scope, "all", input.now);
      const decision = nextOtpBucket(input.now, asBucket(row), { ...budget, cooldownMs: 0 });
      if (!decision.ok) return { ...decision, scope: "global" };
      reserved.push({ scope: budget.scope, next: decision.next, max: budget.max });
    }
    const mobileRow = await lockBucket(tx, "otp_mobile", input.mobileHash, input.now);
    const mobile = nextOtpBucket(input.now, asBucket(mobileRow), {
      windowMs: OTP_WINDOW_MS,
      max: OTP_MAX_IN_WINDOW,
      cooldownMs: OTP_RESEND_MS,
    });
    if (!mobile.ok) return { ...mobile, scope: "mobile" };
    let ip: OtpBucketDecision | null = null;
    if (input.ipHash) {
      const ipRow = await lockBucket(tx, "otp_ip", input.ipHash, input.now);
      ip = nextOtpBucket(input.now, asBucket(ipRow), { windowMs: OTP_IP_WINDOW_MS, max: OTP_IP_MAX, cooldownMs: 0 });
      if (!ip.ok) return { ...ip, scope: "ip" };
    }
    if (spend?.ok && spendPolicy) {
      await saveBucket(tx, "otp_send_spend_day", "all", spend.next);
      for (const [crossed, threshold] of [[spend.warningCrossed, "warning"], [spend.capCrossed, "cap"]] as const) {
        if (crossed) await writeAudit(tx, {
          actorType: "system", action: "otp.send_budget_alert", entityType: "otp_budget",
          metadata: { scope: "otp_send_spend_day", reservedEstimatedIrr: spend.next.hits, limitIrr: spendPolicy.limitIrr, threshold },
        });
      }
    }
    for (const budget of reserved) {
      await saveBucket(tx, budget.scope, "all", budget.next);
      // Threshold crossings produce bounded, durable operational signals.
      if (budget.next.hits === Math.floor(budget.max * 0.8) || budget.next.hits === budget.max) {
        await writeAudit(tx, {
          actorType: "system", action: "otp.send_budget_alert", entityType: "otp_budget",
          metadata: { scope: budget.scope, reservedAttempts: budget.next.hits, limit: budget.max },
        });
      }
    }
    await saveBucket(tx, "otp_mobile", input.mobileHash, mobile.next);
    if (input.ipHash && ip?.ok) await saveBucket(tx, "otp_ip", input.ipHash, ip.next);
    return { ok: true, next: mobile.next, scope: "mobile" };
  });
}


export const OTP_VERIFY_WINDOW_MS = 30 * 60 * 1000;
export const OTP_VERIFY_MOBILE_MAX = 12;
export const OTP_VERIFY_IP_MAX = 60;

/** Counts verification attempts across challenge re-issues, not just per OTP row. */
export async function reserveOtpVerifyAttempt(db: AppDatabase, input: { mobileHash: string; ipHash: string | null; now: number }) {
  return db.transaction(async (tx) => {
    const mobileRow = await lockBucket(tx, "otp_verify_mobile", input.mobileHash, input.now);
    const mobile = nextOtpBucket(input.now, asBucket(mobileRow), { windowMs: OTP_VERIFY_WINDOW_MS, max: OTP_VERIFY_MOBILE_MAX, cooldownMs: 0 });
    if (!mobile.ok) return { ...mobile, scope: "mobile" as const };
    let ip: OtpBucketDecision | null = null;
    if (input.ipHash) {
      const ipRow = await lockBucket(tx, "otp_verify_ip", input.ipHash, input.now);
      ip = nextOtpBucket(input.now, asBucket(ipRow), { windowMs: OTP_VERIFY_WINDOW_MS, max: OTP_VERIFY_IP_MAX, cooldownMs: 0 });
      if (!ip.ok) return { ...ip, scope: "ip" as const };
    }
    await saveBucket(tx, "otp_verify_mobile", input.mobileHash, mobile.next);
    if (input.ipHash && ip?.ok) await saveBucket(tx, "otp_verify_ip", input.ipHash, ip.next);
    return { ok: true as const };
  });
}
