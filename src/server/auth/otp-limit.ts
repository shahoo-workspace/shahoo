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
/** Share of each shared budget that mobiles without an active account may use. The
 * rest stays reserved for existing customers, so a flood of random numbers cannot
 * lock every customer out of login (T02). */
export const OTP_NEW_MOBILE_SHARE = 0.6;
/** Per-network ceiling (IPv4 /24, IPv6 /64) against rotation inside one subnet. */
export const OTP_NET_WINDOW_MS = 30 * 60 * 1000;
export const OTP_NET_MAX = 60;

/** SHAHOO_OTP_DAY_MAX (50..100000, default 500) and SHAHOO_OTP_BURST_MAX (5..10000, default 50, never above the day cap). */
export function otpSendLimits(env: NodeJS.ProcessEnv = process.env) {
  const read = (raw: string | undefined, min: number, max: number, fallback: number) => {
    const value = raw?.trim() && /^\d{1,6}$/.test(raw.trim()) ? Number(raw.trim()) : fallback;
    return value >= min && value <= max ? value : fallback;
  };
  const dayMax = read(env.SHAHOO_OTP_DAY_MAX, 50, 100_000, OTP_SEND_DAY_MAX);
  const burstMax = Math.min(read(env.SHAHOO_OTP_BURST_MAX, 5, 10_000, OTP_SEND_BURST_MAX), dayMax);
  return { dayMax, burstMax };
}

export { ipNetworkKey } from "@/lib/ip-network";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function asBucket(row: {
  hits: number;
  windowStartedAt: Date | string;
  lastRequestAt: Date | string | null;
}): OtpBucket {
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

/** Lock optional estimated spend, day, burst, mobile, network, then IP consistently. Refusals consume no budget.
 * `knownCustomer` (an active account owns this mobile) may use the whole shared budget; any other mobile
 * also counts against the smaller new-mobile lane. */
export async function reserveOtpSend(
  db: AppDatabase,
  input: {
    mobileHash: string;
    ipHash: string | null;
    netHash?: string | null;
    knownCustomer?: boolean;
    now: number;
  },
): Promise<OtpBucketDecision & { scope?: "mobile" | "ip" | "global" }> {
  const { dayMax, burstMax } = otpSendLimits();
  const spendPolicy = smsSpendPolicy(); // Snapshot once; clients cannot choose pricing/budget.
  if (spendPolicy === false)
    return { ok: false, reason: "window", retryAfterSec: 60, scope: "global" };
  return db.transaction(async (tx) => {
    const spend = spendPolicy
      ? nextSmsReservation(
          input.now,
          asBucket(await lockBucket(tx, "otp_send_spend_day", "all", input.now)),
          spendPolicy,
        )
      : null;
    if (spend && !spend.ok) return { ...spend, scope: "global" };
    const budgets = [
      { scope: "otp_send_day", subject: "all", windowMs: OTP_SEND_DAY_MS, max: dayMax },
      { scope: "otp_send_burst", subject: "all", windowMs: OTP_SEND_BURST_MS, max: burstMax },
      ...(input.knownCustomer
        ? []
        : [
            {
              scope: "otp_send_day",
              subject: "new",
              windowMs: OTP_SEND_DAY_MS,
              max: Math.max(1, Math.floor(dayMax * OTP_NEW_MOBILE_SHARE)),
            },
            {
              scope: "otp_send_burst",
              subject: "new",
              windowMs: OTP_SEND_BURST_MS,
              max: Math.max(1, Math.floor(burstMax * OTP_NEW_MOBILE_SHARE)),
            },
          ]),
    ];
    const reserved: { scope: string; subject: string; next: OtpBucket; max: number }[] = [];
    for (const budget of budgets) {
      const row = await lockBucket(tx, budget.scope, budget.subject, input.now);
      const decision = nextOtpBucket(input.now, asBucket(row), {
        windowMs: budget.windowMs,
        max: budget.max,
        cooldownMs: 0,
      });
      if (!decision.ok) return { ...decision, scope: "global" };
      reserved.push({
        scope: budget.scope,
        subject: budget.subject,
        next: decision.next,
        max: budget.max,
      });
    }
    const mobileRow = await lockBucket(tx, "otp_mobile", input.mobileHash, input.now);
    const mobile = nextOtpBucket(input.now, asBucket(mobileRow), {
      windowMs: OTP_WINDOW_MS,
      max: OTP_MAX_IN_WINDOW,
      cooldownMs: OTP_RESEND_MS,
    });
    if (!mobile.ok) return { ...mobile, scope: "mobile" };
    let net: OtpBucketDecision | null = null;
    if (input.netHash) {
      const netRow = await lockBucket(tx, "otp_net", input.netHash, input.now);
      net = nextOtpBucket(input.now, asBucket(netRow), {
        windowMs: OTP_NET_WINDOW_MS,
        max: OTP_NET_MAX,
        cooldownMs: 0,
      });
      if (!net.ok) return { ...net, scope: "ip" };
    }
    let ip: OtpBucketDecision | null = null;
    if (input.ipHash) {
      const ipRow = await lockBucket(tx, "otp_ip", input.ipHash, input.now);
      ip = nextOtpBucket(input.now, asBucket(ipRow), {
        windowMs: OTP_IP_WINDOW_MS,
        max: OTP_IP_MAX,
        cooldownMs: 0,
      });
      if (!ip.ok) return { ...ip, scope: "ip" };
    }
    if (spend?.ok && spendPolicy) {
      await saveBucket(tx, "otp_send_spend_day", "all", spend.next);
      for (const [crossed, threshold] of [
        [spend.warningCrossed, "warning"],
        [spend.capCrossed, "cap"],
      ] as const) {
        if (crossed)
          await writeAudit(tx, {
            actorType: "system",
            action: "otp.send_budget_alert",
            entityType: "otp_budget",
            metadata: {
              scope: "otp_send_spend_day",
              reservedEstimatedIrr: spend.next.hits,
              limitIrr: spendPolicy.limitIrr,
              threshold,
            },
          });
      }
    }
    for (const budget of reserved) {
      await saveBucket(tx, budget.scope, budget.subject, budget.next);
      // Threshold crossings produce bounded, durable operational signals.
      if (budget.next.hits === Math.floor(budget.max * 0.8) || budget.next.hits === budget.max) {
        await writeAudit(tx, {
          actorType: "system",
          action: "otp.send_budget_alert",
          entityType: "otp_budget",
          metadata: {
            scope: budget.subject === "all" ? budget.scope : `${budget.scope}_${budget.subject}`,
            reservedAttempts: budget.next.hits,
            limit: budget.max,
          },
        });
      }
    }
    await saveBucket(tx, "otp_mobile", input.mobileHash, mobile.next);
    if (input.netHash && net?.ok) await saveBucket(tx, "otp_net", input.netHash, net.next);
    if (input.ipHash && ip?.ok) await saveBucket(tx, "otp_ip", input.ipHash, ip.next);
    return { ok: true, next: mobile.next, scope: "mobile" };
  });
}

export const OTP_VERIFY_WINDOW_MS = 30 * 60 * 1000;
export const OTP_VERIFY_MOBILE_MAX = 12;
export const OTP_VERIFY_IP_MAX = 60;

/** Counts verification attempts across challenge re-issues, not just per OTP row. */
export async function reserveOtpVerifyAttempt(
  db: AppDatabase,
  input: { mobileHash: string; ipHash: string | null; now: number },
) {
  return db.transaction(async (tx) => {
    const mobileRow = await lockBucket(tx, "otp_verify_mobile", input.mobileHash, input.now);
    const mobile = nextOtpBucket(input.now, asBucket(mobileRow), {
      windowMs: OTP_VERIFY_WINDOW_MS,
      max: OTP_VERIFY_MOBILE_MAX,
      cooldownMs: 0,
    });
    if (!mobile.ok) return { ...mobile, scope: "mobile" as const };
    let ip: OtpBucketDecision | null = null;
    if (input.ipHash) {
      const ipRow = await lockBucket(tx, "otp_verify_ip", input.ipHash, input.now);
      ip = nextOtpBucket(input.now, asBucket(ipRow), {
        windowMs: OTP_VERIFY_WINDOW_MS,
        max: OTP_VERIFY_IP_MAX,
        cooldownMs: 0,
      });
      if (!ip.ok) return { ...ip, scope: "ip" as const };
    }
    await saveBucket(tx, "otp_verify_mobile", input.mobileHash, mobile.next);
    if (input.ipHash && ip?.ok) await saveBucket(tx, "otp_verify_ip", input.ipHash, ip.next);
    return { ok: true as const };
  });
}
