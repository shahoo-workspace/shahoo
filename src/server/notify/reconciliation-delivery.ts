import { and, asc, eq, exists, inArray, isNull, lte, notExists, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.ts";
import {
  auditLogs,
  notificationDeliveries,
  notifications,
  opsDiagnostics,
  orders,
  paymentAttempts,
} from "../db/schema.ts";
import { needsReview } from "../payments/reconciliation.ts";
import { opsWebhookConfig, sendOpsAlert, type OpsAlertPayload } from "./ops-webhook.ts";
const TEMPLATE = "payment.reconciliation",
  CHANNEL = "ops_webhook";
const LEASE_MS = 15_000,
  MAX_ATTEMPTS = 5,
  PER_RUN = 5;
type ReadDb = Pick<AppDatabase, "select">;

async function unresolvedDiagnostic(db: ReadDb, id: string, now: number) {
  const [row] = await db
    .select({
      id: opsDiagnostics.id,
      attemptId: paymentAttempts.id,
      orderId: paymentAttempts.orderId,
      occurredAt: opsDiagnostics.createdAt,
    })
    .from(opsDiagnostics)
    .innerJoin(paymentAttempts, eq(paymentAttempts.id, opsDiagnostics.entityId))
    .where(
      and(
        eq(opsDiagnostics.id, id),
        eq(opsDiagnostics.kind, TEMPLATE),
        eq(opsDiagnostics.entityType, "payment_attempt"),
        needsReview(now),
      ),
    )
    .limit(1);
  if (!row || !/^[A-Za-z0-9_-]{1,80}$/.test(row.attemptId)) return null;
  const stage =
    row.id === `pay-recon:new:${row.attemptId}`
      ? "new"
      : row.id === `pay-recon:aged:${row.attemptId}`
        ? "aged"
        : null;
  if (!stage) return null;
  return {
    orderId: row.orderId,
    payload: {
      version: 1,
      event: TEMPLATE,
      id: row.id,
      stage,
      attemptId: row.attemptId,
      occurredAt: new Date(row.occurredAt).toISOString(),
    } as OpsAlertPayload,
  };
}

async function recordDeadLetter(db: Pick<AppDatabase, "insert">, notificationId: string) {
  await db
    .insert(opsDiagnostics)
    .values({
      id: `ops-alert-dead:${notificationId}`,
      kind: "payment.alert_delivery",
      entityType: "notification",
      entityId: notificationId,
      message: "ارسال هشدار عملیاتی تأیید نشد؛ صف تحویل را بررسی کنید.",
      metadata: { code: "retry_exhausted", attempts: MAX_ATTEMPTS },
    })
    .onConflictDoNothing();
}

/** Internal bounded maintenance operation. No table access or network when disabled. */
export async function deliverReconciliationAlerts(
  db: AppDatabase,
  options: {
    env?: NodeJS.ProcessEnv;
    fetcher?: typeof fetch;
    now?: () => number;
    deadline?: number;
  } = {},
) {
  const config = opsWebhookConfig(options.env);
  const summary = {
    enabled: Boolean(config),
    queued: 0,
    acknowledged: 0,
    retry: 0,
    dead: 0,
    cancelled: 0,
  };
  if (!config) return summary;
  const clock = options.now ?? Date.now;
  const missing = notExists(
    db
      .select({ id: notificationDeliveries.notificationId })
      .from(notificationDeliveries)
      .where(eq(notificationDeliveries.diagnosticId, opsDiagnostics.id)),
  );
  const candidates = await db
    .select({ id: opsDiagnostics.id })
    .from(opsDiagnostics)
    .innerJoin(paymentAttempts, eq(paymentAttempts.id, opsDiagnostics.entityId))
    .where(
      and(
        eq(opsDiagnostics.kind, TEMPLATE),
        eq(opsDiagnostics.entityType, "payment_attempt"),
        needsReview(clock()),
        missing,
      ),
    )
    .orderBy(asc(opsDiagnostics.createdAt), asc(opsDiagnostics.id))
    .limit(20);
  for (const candidate of candidates) {
    await db.transaction(async (tx) => {
      const observed = await unresolvedDiagnostic(tx, candidate.id, clock());
      if (!observed) return;
      // Same order-first lock order as settlement/cancellation; recheck after waiting.
      await tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.id, observed.orderId))
        .for("update");
      const current = await unresolvedDiagnostic(tx, candidate.id, clock());
      if (!current) return;
      const id = `ntf-ops-${candidate.id}`;
      await tx
        .insert(notifications)
        .values({
          id,
          channel: CHANNEL,
          templateKey: TEMPLATE,
          eventKey: TEMPLATE,
          recipient: "ops-webhook",
          body: JSON.stringify(current.payload),
          status: "stored",
        })
        .onConflictDoNothing();
      const rows = await tx
        .insert(notificationDeliveries)
        .values({
          notificationId: id,
          diagnosticId: candidate.id,
          nextAttemptAt: new Date(clock()),
        })
        .onConflictDoNothing()
        .returning({ id: notificationDeliveries.notificationId });
      summary.queued += rows.length;
    });
  }
  for (let count = 0; count < PER_RUN; count++) {
    if (clock() + 4_000 > (options.deadline ?? Infinity)) break;
    const claim = await db.transaction(async (tx) => {
      const now = clock();
      const dedicatedNotice = exists(
        tx
          .select({ id: notifications.id })
          .from(notifications)
          .where(
            and(
              eq(notifications.id, notificationDeliveries.notificationId),
              eq(notifications.channel, CHANNEL),
              eq(notifications.templateKey, TEMPLATE),
              eq(notifications.eventKey, TEMPLATE),
              eq(notifications.recipient, "ops-webhook"),
              isNull(notifications.customerId),
              isNull(notifications.orderId),
            ),
          ),
      );
      const [row] = await tx
        .select()
        .from(notificationDeliveries)
        .where(
          and(
            dedicatedNotice,
            or(
              and(
                inArray(notificationDeliveries.state, ["pending", "retry"]),
                lte(notificationDeliveries.nextAttemptAt, new Date(now)),
              ),
              and(
                eq(notificationDeliveries.state, "sending"),
                lte(notificationDeliveries.leaseUntil, new Date(now)),
              ),
            ),
          ),
        )
        .orderBy(
          asc(notificationDeliveries.nextAttemptAt),
          asc(notificationDeliveries.notificationId),
        )
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;
      const current = await unresolvedDiagnostic(tx, row.diagnosticId, now);
      if (!current || row.attemptCount >= MAX_ATTEMPTS) {
        const state = current ? "dead" : "cancelled";
        await tx
          .update(notificationDeliveries)
          .set({
            state,
            leaseToken: null,
            leaseUntil: null,
            lastErrorCode: current ? "ops_alert_retry_exhausted" : null,
          })
          .where(eq(notificationDeliveries.notificationId, row.notificationId));
        await tx
          .update(notifications)
          .set({
            status: current ? "failed" : "cancelled",
            error: current ? "ops_alert_retry_exhausted" : null,
          })
          .where(eq(notifications.id, row.notificationId));
        if (state === "dead") await recordDeadLetter(tx, row.notificationId);
        summary[state]++;
        return { skipped: true as const };
      }
      const token = randomUUID(),
        attempt = row.attemptCount + 1;
      await tx
        .update(notificationDeliveries)
        .set({
          state: "sending",
          attemptCount: attempt,
          leaseToken: token,
          leaseUntil: new Date(now + LEASE_MS),
          lastErrorCode: null,
        })
        .where(eq(notificationDeliveries.notificationId, row.notificationId));
      return { id: row.notificationId, payload: current.payload, token, attempt };
    });
    if (!claim) break;
    if ("skipped" in claim) continue;
    const outcome = await sendOpsAlert(config, claim.payload, options.fetcher, clock());
    await db.transaction(async (tx) => {
      const acknowledged = outcome === "acknowledged",
        exhausted = claim.attempt >= MAX_ATTEMPTS;
      const state = acknowledged ? "delivered" : exhausted ? "dead" : "retry";
      const [saved] = await tx
        .update(notificationDeliveries)
        .set({
          state,
          leaseToken: null,
          leaseUntil: null,
          deliveredAt: acknowledged ? new Date(clock()) : null,
          lastErrorCode: acknowledged ? null : `ops_alert_${outcome}`,
          nextAttemptAt: new Date(
            clock() + Math.min(300_000 * 2 ** (claim.attempt - 1), 3_600_000),
          ),
        })
        .where(
          and(
            eq(notificationDeliveries.notificationId, claim.id),
            eq(notificationDeliveries.state, "sending"),
            eq(notificationDeliveries.leaseToken, claim.token),
          ),
        )
        .returning({ id: notificationDeliveries.notificationId });
      if (!saved) return; // A stale completion cannot overwrite a reclaimed lease.
      await tx
        .update(notifications)
        .set({
          status: acknowledged ? "delivered" : exhausted ? "failed" : "stored",
          error: acknowledged ? null : `ops_alert_${outcome}`,
        })
        .where(eq(notifications.id, claim.id));
      await tx
        .insert(auditLogs)
        .values({
          id: `aud-ops-alert-${claim.id}-${claim.attempt}`,
          actorType: "system",
          action: acknowledged ? "ops.alert_acknowledged" : "ops.alert_unconfirmed",
          entityType: "notification",
          entityId: claim.id,
          metadata: { stage: claim.payload.stage, attempt: claim.attempt, outcome },
        })
        .onConflictDoNothing();
      if (state === "dead") await recordDeadLetter(tx, claim.id);
      if (acknowledged) summary.acknowledged++;
      else summary[state === "dead" ? "dead" : "retry"]++;
    });
  }
  return summary;
}
