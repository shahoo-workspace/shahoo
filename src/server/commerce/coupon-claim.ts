import { and, eq, ne, or, sql } from "drizzle-orm";
import type { AppDatabase } from "../db/client";
import { coupons, orders } from "../db/schema";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

export type CouponClaim = "ok" | "exhausted" | "per_customer";

/**
 * Count one use of a coupon inside the caller's transaction (T03).
 * Enforces the active flag, the global usage limit and the optional
 * per-customer limit. Per-customer uses are counted by customer id OR delivery
 * mobile, so switching between guest and account does not reset the count; an
 * unpaid order whose hold was released (expired/cancelled) no longer counts,
 * matching the usedCount restore on release.
 */
export async function claimCouponUse(
  tx: Tx,
  input: { couponId: string; customerId: string | null; mobile: string; excludeOrderId?: string },
): Promise<CouponClaim> {
  const [coupon] = await tx
    .select({ perCustomerLimit: coupons.perCustomerLimit })
    .from(coupons)
    .where(eq(coupons.id, input.couponId))
    .limit(1);
  if (!coupon) return "exhausted";
  if (coupon.perCustomerLimit !== null) {
    // Lock both identities in a stable order: account holders may use different
    // delivery mobiles, while guests may later sign in with the same mobile.
    const identities = [
      `mobile:${input.mobile}`,
      ...(input.customerId ? [`account:${input.customerId}`] : []),
    ].sort();
    for (const identity of identities) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`coupon-use:${input.couponId}:${identity}`}))`,
      );
    }
    const holder = input.customerId
      ? or(eq(orders.customerId, input.customerId), eq(orders.mobile, input.mobile))
      : eq(orders.mobile, input.mobile);
    const [used] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(orders)
      .where(
        and(
          eq(orders.couponId, input.couponId),
          holder,
          input.excludeOrderId ? ne(orders.id, input.excludeOrderId) : undefined,
          sql`not (${orders.paymentStatus} = 'unpaid' and ${orders.status} in ('expired', 'cancelled'))`,
        ),
      );
    if (Number(used?.n ?? 0) >= coupon.perCustomerLimit) return "per_customer";
  }
  const bumped = await tx
    .update(coupons)
    .set({ usedCount: sql`${coupons.usedCount} + 1`, updatedAt: new Date() })
    .where(
      and(
        eq(coupons.id, input.couponId),
        eq(coupons.isActive, true),
        sql`(${coupons.usageLimit} is null or ${coupons.usedCount} < ${coupons.usageLimit})`,
      ),
    )
    .returning({ id: coupons.id });
  return bumped.length === 0 ? "exhausted" : "ok";
}
