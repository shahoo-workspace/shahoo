import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  initiatePayPingPayment,
  retryPayPingSettlement,
  retryPayPingVerification,
  reviewPayPingUnknownAttempt,
  retryPayPingVerificationForAdmin,
  retryPayPingSettlementForAdmin,
} from "./payping-lifecycle.ts";

export const initiatePayPingPaymentFn = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({ orderId: z.string().min(1).max(80), idempotencyKey: z.string().uuid() })
      .parse(input),
  )
  .handler(({ data }) => initiatePayPingPayment(data.orderId, data.idempotencyKey));

export const retryPayPingSettlementFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(({ data }) => retryPayPingSettlement(data.attemptId));

export const retryPayPingVerificationFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(({ data }) => retryPayPingVerification(data.attemptId));

export const reviewPayPingUnknownAttemptFn = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        attemptId: z.string().min(1).max(80),
        decision: z.literal("manual_review"),
        note: z.string().min(10).max(500),
      })
      .parse(input),
  )
  .handler(({ data }) => reviewPayPingUnknownAttempt(data.attemptId, data.decision, data.note));

export const retryPayPingVerificationForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(({ data }) => retryPayPingVerificationForAdmin(data.attemptId));

export const retryPayPingSettlementForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(({ data }) => retryPayPingSettlementForAdmin(data.attemptId));

export const cancelUnusedPayPingForCustomerFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ orderId: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) =>
    (await import("./cancellation.ts")).cancelUnusedPayPingForCustomer(data.orderId),
  );

export const cancelUnusedPayPingForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) =>
    (await import("./cancellation.ts")).cancelUnusedPayPingForAdmin(data.attemptId),
  );

export const reverseUnsettledPayPingForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ attemptId: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) =>
    (await import("./reversal.ts")).reverseUnsettledPayPingForAdmin(data.attemptId),
  );

// ---------------------------------------------------------------------------
// Provider-neutral entry points (PayPing, Zarinpal, Zibal, sandbox).
// The storefront calls startOnlinePaymentFn; it dispatches to the active gateway.
// ---------------------------------------------------------------------------
const paymentStartSchema = z.object({
  orderId: z.string().min(1).max(80),
  idempotencyKey: z.string().uuid(),
});

export const startOnlinePaymentFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => paymentStartSchema.parse(input))
  .handler(async ({ data }) => {
    const { selectedGatewayKey, resolveGateway } = await import("./gateways/index.ts");
    if (selectedGatewayKey() === "payping")
      return initiatePayPingPayment(data.orderId, data.idempotencyKey);
    const gateway = resolveGateway();
    if (!gateway) throw new Error("payment_disabled");
    const { requireCustomer } = await import("../auth/guard.ts");
    const { db, customer } = await requireCustomer();
    const { initiateGatewayPaymentForCustomer } = await import("./gateway-lifecycle.ts");
    return initiateGatewayPaymentForCustomer(
      db,
      gateway,
      customer.id,
      data.orderId,
      data.idempotencyKey,
    );
  });

const attemptSchema = z.object({ attemptId: z.string().min(1).max(80) });

export const retryGatewayVerificationForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => attemptSchema.parse(input))
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("../auth/guard.ts");
    const { db } = await requireAdmin("orders.write");
    const { paymentAttempts } = await import("../db/schema.ts");
    const { eq } = await import("drizzle-orm");
    const [attempt] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, data.attemptId))
      .limit(1);
    if (!attempt || attempt.provider === "payping") throw new Error("payment_attempt_not_found");
    const { resolveGatewayByKey } = await import("./gateways/index.ts");
    const gateway = resolveGatewayByKey(attempt.provider);
    if (!gateway?.canReverifyWithoutCallback) throw new Error("payment_verification_not_retryable");
    const { verifyAndSettleGatewayAttempt } = await import("./gateway-lifecycle.ts");
    return { outcome: await verifyAndSettleGatewayAttempt(db, gateway, attempt) };
  });

export const retryGatewaySettlementForAdminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => attemptSchema.parse(input))
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("../auth/guard.ts");
    const { db } = await requireAdmin("orders.write");
    const { settleGatewayAttempt } = await import("./gateway-lifecycle.ts");
    return settleGatewayAttempt(db, data.attemptId);
  });

const sandboxCodeSchema = z.object({ code: z.string().regex(/^sbx-[0-9a-f-]{36}$/) });

/** Sandbox "bank page" details. Staff only: the sandbox never lets a customer pay themselves. */
export const sandboxPaymentDetailsFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => sandboxCodeSchema.parse(input))
  .handler(async ({ data }) => {
    const { resolveGatewayByKey } = await import("./gateways/index.ts");
    if (!resolveGatewayByKey("sandbox")) return { enabled: false as const };
    const { requireAdmin } = await import("../auth/guard.ts");
    let db;
    try {
      ({ db } = await requireAdmin("orders.write"));
    } catch {
      return { enabled: true as const, staff: false as const };
    }
    const { paymentAttempts, orders } = await import("../db/schema.ts");
    const { and, eq } = await import("drizzle-orm");
    const [row] = await db
      .select({
        state: paymentAttempts.state,
        amountIrr: paymentAttempts.amountIrr,
        publicCode: orders.publicCode,
      })
      .from(paymentAttempts)
      .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
      .where(
        and(
          eq(paymentAttempts.provider, "sandbox"),
          eq(paymentAttempts.providerPaymentCode, data.code),
        ),
      )
      .limit(1);
    if (!row) return { enabled: true as const, staff: true as const, found: false as const };
    return {
      enabled: true as const,
      staff: true as const,
      found: true as const,
      state: row.state,
      amountIrr: Number(row.amountIrr),
      publicCode: row.publicCode,
    };
  });

export const sandboxDecideFn = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    sandboxCodeSchema.extend({ outcome: z.enum(["success", "failed"]) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { resolveGatewayByKey } = await import("./gateways/index.ts");
    if (!resolveGatewayByKey("sandbox")) throw new Error("payment_disabled");
    const { requireAdmin } = await import("../auth/guard.ts");
    const { db, admin } = await requireAdmin("orders.write");
    const { paymentAttempts } = await import("../db/schema.ts");
    const { and, eq } = await import("drizzle-orm");
    const [attempt] = await db
      .select()
      .from(paymentAttempts)
      .where(
        and(
          eq(paymentAttempts.provider, "sandbox"),
          eq(paymentAttempts.providerPaymentCode, data.code),
        ),
      )
      .limit(1);
    if (!attempt || attempt.state !== "redirect_pending")
      throw new Error("payment_attempt_not_found");
    const { sandboxSignature } = await import("./gateways/sandbox.ts");
    const sig = sandboxSignature(
      process.env.PAYMENT_SANDBOX_SECRET!.trim(),
      data.code,
      Number(attempt.amountIrr),
      data.outcome,
    );
    const { writeAudit } = await import("../auth/audit.ts");
    await db.transaction((tx) =>
      writeAudit(tx, {
        actorType: "admin",
        actorId: admin.id,
        action: "payment.sandbox_decision",
        entityType: "payment_attempt",
        entityId: attempt.id,
        metadata: { outcome: data.outcome },
      }),
    );
    const query = new URLSearchParams({ code: data.code, status: data.outcome, sig });
    return { location: `/api/payment/gateway/sandbox/callback?${query}` };
  });

/** Storefront/admin: which online gateway is active (no secrets). */
export const onlinePaymentInfoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { onlinePaymentInfo } = await import("./gateways/index.ts");
  return onlinePaymentInfo();
});
