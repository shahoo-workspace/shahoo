import { and, asc, eq, inArray, isNull, lt } from "drizzle-orm";
import { requireAdmin, requireCustomer } from "../auth/guard.ts";
import { writeAudit } from "../auth/audit.ts";
import type { AppDatabase } from "../db/client.ts";
import { auditLogs, orders, paymentAttempts } from "../db/schema.ts";
import {
  PAYPING_CANCEL_REQUESTED,
  payPingCancellationEnabled,
  withdrawUnusedPayPingIntent,
} from "./payping-cancel.ts";

export type CancellationResult = {
  ok: boolean;
  state: "cancelled" | "expired" | "unknown";
  reconciliationRequired: boolean;
};
type Actor = { actorType: "customer" | "admin"; actorId: string };

/** Internal business operation; public wrappers authenticate and enforce ownership/permissions. */
export async function cancelUnusedPayPingAttempt(
  db: AppDatabase,
  attemptId: string,
  actor: Actor,
): Promise<CancellationResult> {
  if (!payPingCancellationEnabled()) throw new Error("payping_cancellation_disabled");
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
    if (!order || (actor.actorType === "customer" && order.customerId !== actor.actorId))
      throw new Error("payment_attempt_not_found");
    const [attempt] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .for("update")
      .limit(1);
    if (!attempt || attempt.provider !== "payping") throw new Error("payment_not_cancellable");
    if (
      ["cancelled", "expired"].includes(attempt.state) &&
      attempt.settlementError === "payping_cancel_confirmed" &&
      !attempt.reconciliationRequired &&
      !attempt.verifiedAt &&
      !attempt.providerReferenceId
    )
      return { repeat: attempt.state as "cancelled" | "expired" };
    if (
      order.paymentStatus !== "unpaid" ||
      attempt.amountIrr !== order.totalIrr ||
      !attempt.providerPaymentCode ||
      !["redirect_pending", "provider_outcome_unknown", "manual_review"].includes(attempt.state) ||
      attempt.verifiedAt ||
      attempt.providerReferenceId ||
      attempt.verificationPaymentRefId
    )
      throw new Error("payment_not_cancellable");
    const [audit] = await tx
      .insert(auditLogs)
      .values({
        id: `aud-payping-cancel-${attempt.id}`,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: "payment.cancel_requested",
        entityType: "payment_attempt",
        entityId: attempt.id,
        metadata: { orderId: order.id, provider: "payping" },
      })
      .onConflictDoNothing()
      .returning({ id: auditLogs.id });
    if (!audit) return { repeat: "unknown" as const };
    await tx
      .update(paymentAttempts)
      .set({
        state: "manual_review",
        reconciliationRequired: true,
        settlementError: PAYPING_CANCEL_REQUESTED,
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    return { attempt };
  });
  if (claim.repeat)
    return {
      ok: claim.repeat !== "unknown",
      state: claim.repeat,
      reconciliationRequired: claim.repeat === "unknown",
    };
  const attempt = claim.attempt!;
  const proof = await withdrawUnusedPayPingIntent(
    {
      apiKey: process.env.PAYPING_API_KEY?.trim() ?? "",
      returnUrl: process.env.PAYPING_RETURN_URL ?? "",
    },
    {
      paymentCode: attempt.providerPaymentCode!,
      clientRefId: attempt.idempotencyKey,
    },
  );
  return db.transaction(async (tx) => {
    await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, attempt.orderId))
      .for("update");
    const [current] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attempt.id))
      .for("update")
      .limit(1);
    const unchanged =
      current?.state === "manual_review" &&
      current.settlementError === PAYPING_CANCEL_REQUESTED &&
      !current.verifiedAt &&
      !current.providerReferenceId &&
      !current.verificationPaymentRefId;
    const terminal = proof.confirmed && unchanged;
    const expired =
      current?.expiresAt !== null &&
      current?.expiresAt !== undefined &&
      new Date(current.expiresAt).getTime() <= Date.now();
    const state = terminal
      ? expired
        ? ("expired" as const)
        : ("cancelled" as const)
      : ("unknown" as const);
    if (
      current?.state === "manual_review" &&
      current.settlementError === PAYPING_CANCEL_REQUESTED
    ) {
      await tx
        .update(paymentAttempts)
        .set({
          state: terminal ? state : "provider_outcome_unknown",
          reconciliationRequired: !terminal,
          settlementError: terminal ? "payping_cancel_confirmed" : "payping_cancel_outcome_unknown",
          updatedAt: new Date(),
        })
        .where(eq(paymentAttempts.id, attempt.id));
    }
    await writeAudit(tx, {
      ...actor,
      action: terminal ? "payment.cancel_confirmed" : "payment.cancel_unresolved",
      entityType: "payment_attempt",
      entityId: attempt.id,
      metadata: {
        provider: "payping",
        proof: proof.confirmed ? "delete_204" : proof.reason,
        state,
      },
    });
    return { ok: terminal, state, reconciliationRequired: !terminal };
  });
}

export async function cancelUnusedPayPingForCustomer(orderId: string) {
  const { db, customer } = await requireCustomer();
  if (!payPingCancellationEnabled()) throw new Error("payping_cancellation_disabled");
  const rows = await db
    .select({ id: paymentAttempts.id })
    .from(paymentAttempts)
    .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.customerId, customer.id),
        eq(paymentAttempts.provider, "payping"),
        inArray(paymentAttempts.state, [
          "redirect_pending",
          "provider_outcome_unknown",
          "manual_review",
        ]),
      ),
    )
    .limit(2);
  if (rows.length !== 1) throw new Error("payment_not_cancellable");
  return cancelUnusedPayPingAttempt(db, rows[0].id, {
    actorType: "customer",
    actorId: customer.id,
  });
}

export async function cancelUnusedPayPingForAdmin(attemptId: string) {
  const { db, admin } = await requireAdmin("orders.write");
  if (!admin.permissions.includes("orders.read")) throw new Error("payment_access_denied");
  return cancelUnusedPayPingAttempt(db, attemptId, { actorType: "admin", actorId: admin.id });
}

/** A local deadline means reconciliation is needed, never that a charge failed. No provider call. */
export async function markExpiredPayPingAttempts(db: AppDatabase, now = Date.now()) {
  const candidates = await db
    .select({ id: paymentAttempts.id })
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.provider, "payping"),
        eq(paymentAttempts.state, "redirect_pending"),
        lt(paymentAttempts.expiresAt, new Date(now)),
        isNull(paymentAttempts.verifiedAt),
        isNull(paymentAttempts.providerReferenceId),
      ),
    )
    .orderBy(asc(paymentAttempts.expiresAt))
    .limit(100);
  let marked = 0;
  for (const candidate of candidates) {
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(paymentAttempts)
        .set({
          state: "provider_outcome_unknown",
          reconciliationRequired: true,
          settlementError: "payping_local_deadline_elapsed",
          updatedAt: new Date(now),
        })
        .where(
          and(
            eq(paymentAttempts.id, candidate.id),
            eq(paymentAttempts.state, "redirect_pending"),
            lt(paymentAttempts.expiresAt, new Date(now)),
            isNull(paymentAttempts.verifiedAt),
            isNull(paymentAttempts.providerReferenceId),
          ),
        )
        .returning({ id: paymentAttempts.id });
      if (!updated) return;
      await writeAudit(tx, {
        actorType: "system",
        action: "payment.deadline_elapsed",
        entityType: "payment_attempt",
        entityId: updated.id,
        metadata: { state: "provider_outcome_unknown", reconciliationRequired: true },
      });
      marked++;
    });
  }
  return marked;
}
