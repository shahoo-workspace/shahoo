import { and, eq } from "drizzle-orm";
import { requireAdmin } from "../auth/guard.ts";
import type { AppDatabase } from "../db/client.ts";
import { auditLogs, orders, paymentAttempts, payments } from "../db/schema.ts";
import {
  payPingReversalEnabled,
  PAYPING_REVERSAL_REQUESTED,
  payPingReversalCandidate,
  reverseVerifiedPayPing,
} from "./payping-reverse.ts";
export type ReversalResult = {
  ok: boolean;
  providerOutcome: "confirmed" | "unknown";
  reconciliationRequired: true;
};
const result = (confirmed: boolean): ReversalResult => ({
  ok: confirmed,
  providerOutcome: confirmed ? "confirmed" : "unknown",
  reconciliationRequired: true,
});

/** Internal operation. Public entry point enforces both administrative permissions. */
export async function reverseUnsettledPayPingAttempt(
  db: AppDatabase,
  attemptId: string,
  adminId: string,
): Promise<ReversalResult> {
  if (!payPingReversalEnabled()) throw new Error("payping_reversal_disabled");
  const claim = await db.transaction(async (tx) => {
    const [found] = await tx
      .select({ orderId: paymentAttempts.orderId })
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .limit(1);
    if (!found) throw new Error("payment_attempt_not_found");
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, found.orderId))
      .for("update")
      .limit(1);
    const [attempt] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .for("update")
      .limit(1);
    const [prior] = await tx
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(eq(auditLogs.id, `aud-payping-reverse-${attemptId}`))
      .limit(1);
    if (prior) {
      const [saved] = await tx
        .select({ metadata: auditLogs.metadata })
        .from(auditLogs)
        .where(eq(auditLogs.id, `aud-payping-reverse-result-${attemptId}`))
        .limit(1);
      return { repeat: saved?.metadata?.providerOutcome === "confirmed" };
    }
    const [created] = await tx
      .select({ metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, attemptId),
          eq(auditLogs.action, "payment.initiated"),
          eq(auditLogs.entityType, "payment_attempt"),
        ),
      )
      .limit(1);
    if (
      !order ||
      !attempt ||
      !payPingReversalCandidate(attempt, order, created?.metadata?.reversibleRequested === true)
    )
      throw new Error("payment_not_reversible");
    // Any local financial record needs separate reconciliation, never this narrow compensation path.
    const [financial] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .limit(1);
    if (financial) throw new Error("payment_financial_record_exists");
    await tx.insert(auditLogs).values({
      id: `aud-payping-reverse-${attempt.id}`,
      actorType: "admin",
      actorId: adminId,
      action: "payment.reversal_requested",
      entityType: "order",
      entityId: order.id,
      metadata: {
        attemptId: attempt.id,
        provider: "payping",
        amountIrr: attempt.amountIrr,
        operation: "full_reversal",
      },
    });
    await tx
      .update(paymentAttempts)
      .set({
        state: "manual_review",
        reconciliationRequired: true,
        settlementError: PAYPING_REVERSAL_REQUESTED,
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    return { attempt };
  });
  if ("repeat" in claim) return result(Boolean(claim.repeat));
  const attempt = claim.attempt;
  const proof = await reverseVerifiedPayPing({
    apiKey: process.env.PAYPING_API_KEY?.trim() ?? "",
    paymentCode: attempt.providerPaymentCode!,
    paymentRefId: attempt.verificationPaymentRefId!,
    clientRefId: attempt.idempotencyKey,
    amountIrr: attempt.amountIrr,
    createdAt: new Date(attempt.createdAt),
  });
  await db.transaction(async (tx) => {
    await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, attempt.orderId))
      .for("update");
    await tx.insert(auditLogs).values({
      id: `aud-payping-reverse-result-${attempt.id}`,
      actorType: "admin",
      actorId: adminId,
      action: "payment.reversal_result",
      entityType: "payment_attempt",
      entityId: attempt.id,
      metadata: {
        provider: "payping",
        providerOutcome: proof.confirmed ? "confirmed" : "unknown",
        amountIrr: attempt.amountIrr,
        ...(proof.confirmed ? { reversedAt: proof.reversedAt, originalIdentityMatched: true } : {}),
      },
    });
    await tx
      .update(paymentAttempts)
      .set({
        state: "manual_review",
        reconciliationRequired: true,
        settlementError: proof.confirmed
          ? "payping_reversal_confirmed"
          : "payping_reversal_outcome_unknown",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          eq(paymentAttempts.settlementError, PAYPING_REVERSAL_REQUESTED),
        ),
      );
  });
  return result(proof.confirmed);
}
export async function reverseUnsettledPayPingForAdmin(attemptId: string) {
  const { db, admin } = await requireAdmin("orders.write");
  if (!admin.permissions.includes("orders.read")) throw new Error("payment_access_denied");
  return reverseUnsettledPayPingAttempt(db, attemptId, admin.id);
}
