import { and, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { requireAdmin, requireCustomer } from "../auth/guard.ts";
import { openDb } from "../auth/db.ts";
import { writeAudit } from "../auth/audit.ts";
import type { AppDatabase } from "../db/client.ts";
import { paymentAttempts, orders, auditLogs } from "../db/schema.ts";
import { captureVerifiedPayment, type PaymentProvider } from "./service.ts";
import {
  createPayPingIntent,
  payPingAttemptBelongsToCustomer,
  payPingConfigured,
  verifyPayPingPayment,
  paymentAmountToPayPingToman,
  payPingOrderPayable,
  payPingAttemptCanResume,
  payPingAttemptBlocksNew,
} from "./payping.ts";

import { hasPayPingReversalClaim } from "./reversal-claim.ts";
import {
  payPingReversalEnabled,
  payPingReversalFenced,
  PAYPING_REVERSAL_PREFIX,
} from "./payping-reverse.ts";
import { PAYPING_CANCEL_REQUESTED } from "./payping-cancel.ts";

const MAX_CALLBACK_BYTES = 32 * 1024;
const SETTLEMENT_LEASE_MS = 5 * 60 * 1000;
const callbackSchema = z.object({
  status: z.coerce.number().int().optional(),
  errorCode: z.string().trim().max(100).optional(),
  clientRefId: z.string().trim().min(1).max(100).optional(),
  paymentCode: z.string().trim().min(1).max(100).optional(),
  paymentRefId: z.coerce.number().int().positive().optional(),
  amount: z.coerce.number().int().positive().optional(),
  data: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
});

const localSettlementProvider: PaymentProvider = {
  key: "payping",
  configured: () => true,
  async createIntent(input) {
    return { authority: input.idempotencyKey };
  },
  async verify(input) {
    return { ok: true, referenceId: input.token };
  },
};

function payPingConfig(): { apiKey: string; returnUrl: string } {
  return {
    apiKey: process.env.PAYPING_API_KEY?.trim() ?? "",
    returnUrl: process.env.PAYPING_RETURN_URL?.trim() ?? "",
  };
}

export async function initiatePayPingPayment(orderId: string, idempotencyKey: string) {
  const { db, customer } = await requireCustomer();
  return initiatePayPingPaymentForCustomer(db, customer.id, orderId, idempotencyKey);
}

/** Internal business operation; the public server function always authenticates first. */
export async function initiatePayPingPaymentForCustomer(
  db: AppDatabase,
  customerId: string,
  orderId: string,
  idempotencyKey: string,
) {
  if (!payPingConfigured(process.env)) throw new Error("payping_disabled");
  if (!z.string().uuid().safeParse(idempotencyKey).success) throw new Error("payment_key_invalid");
  const reversibleRequested = payPingReversalEnabled();
  const prepared = await db.transaction(async (tx) => {
    // Serialize competing starts with each other and with hold release/cancellation.
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .for("update")
      .limit(1);
    if (!order) throw new Error("order_not_found");
    if (!payPingOrderPayable(order)) throw new Error("order_not_payable");
    const providerAmountToman = paymentAmountToPayPingToman(order.totalIrr);
    const [existing] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.idempotencyKey, idempotencyKey))
      .limit(1);
    if (
      existing &&
      (existing.orderId !== order.id ||
        existing.amountIrr !== order.totalIrr ||
        existing.provider !== "payping")
    )
      throw new Error("payment_key_conflict");
    if (existing) {
      if (!payPingAttemptCanResume(existing, order.totalIrr))
        throw new Error("payment_reconciliation_required");
      return {
        order,
        attemptId: existing.id,
        redirectUrl: `https://api.payping.ir/v3/pay/start/${encodeURIComponent(existing.providerPaymentCode!)}`,
      };
    }
    const previous = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, order.id));
    const blockers = previous.filter(payPingAttemptBlocksNew);
    if (blockers.length) {
      const active = blockers[0];
      if (blockers.length !== 1 || !payPingAttemptCanResume(active, order.totalIrr))
        throw new Error("payment_reconciliation_required");
      // A new browser key resumes the same durable intent, never creates a second one.
      return {
        order,
        attemptId: active.id,
        redirectUrl: `https://api.payping.ir/v3/pay/start/${encodeURIComponent(active.providerPaymentCode!)}`,
      };
    }
    const attemptId = `patt-${crypto.randomUUID()}`;
    await tx.insert(paymentAttempts).values({
      id: attemptId,
      orderId: order.id,
      provider: "payping",
      amountIrr: order.totalIrr,
      providerAmountToman,
      currency: "IRR",
      idempotencyKey,
      state: "initiated",
      expiresAt: order.stockHoldUntil,
    });
    await writeAudit(tx, {
      actorType: "customer",
      actorId: customerId,
      action: "payment.initiated",
      entityType: "payment_attempt",
      entityId: attemptId,
      metadata: {
        orderId: order.id,
        provider: "payping",
        ...(reversibleRequested ? { reversibleRequested: true } : {}),
      },
    });
    return { order, attemptId, redirectUrl: null, reversibleRequested };
  });
  if (prepared.redirectUrl)
    return { attemptId: prepared.attemptId, redirectUrl: prepared.redirectUrl };
  const { order, attemptId } = prepared;
  try {
    const intent = await createPayPingIntent(payPingConfig(), {
      amountIrr: order.totalIrr,
      clientRefId: idempotencyKey,
      description: order.publicCode,
      isReversible: prepared.reversibleRequested,
    });
    const ready = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .for("update")
        .limit(1);
      const payable =
        current && payPingOrderPayable(current) && current.totalIrr === order.totalIrr;
      const [updated] = await tx
        .update(paymentAttempts)
        .set({
          providerPaymentCode: intent.paymentCode,
          providerRequestRef: idempotencyKey,
          state: payable ? "redirect_pending" : "provider_outcome_unknown",
          reconciliationRequired: !payable,
          settlementError: payable ? null : "payment_hold_expired_during_initiation",
          updatedAt: new Date(),
        })
        .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.state, "initiated")))
        .returning({ id: paymentAttempts.id });
      return payable && Boolean(updated);
    });
    if (!ready) throw new Error("payment_reconciliation_required");
    return { attemptId, redirectUrl: intent.url };
  } catch {
    // Even creation errors may have reached the provider. Never release the active slot.
    // Do not downgrade concurrent callback/settlement evidence.
    await db
      .update(paymentAttempts)
      .set({
        state: "provider_outcome_unknown",
        reconciliationRequired: true,
        settlementError: "payping_intent_outcome_unknown",
        updatedAt: new Date(),
      })
      .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.state, "initiated")));
    throw new Error("payment_reconciliation_required");
  }
}

async function claimSettlement(db: AppDatabase, attemptId: string) {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ orderId: paymentAttempts.orderId })
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .limit(1);
    if (!found) throw new Error("payment_attempt_not_found");
    await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, found.orderId))
      .for("update");
    if (await hasPayPingReversalClaim(tx, found.orderId))
      throw new Error("payment_reconciliation_required");
    await tx
      .update(paymentAttempts)
      .set({
        state: "local_settlement_pending",
        reconciliationRequired: true,
        settlementError: "settlement_lease_expired",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attemptId),
          eq(paymentAttempts.state, "settling"),
          lt(paymentAttempts.updatedAt, new Date(Date.now() - SETTLEMENT_LEASE_MS)),
        ),
      );
    const [claimed] = await tx
      .update(paymentAttempts)
      .set({ state: "settling", updatedAt: new Date() })
      .where(
        and(
          eq(paymentAttempts.id, attemptId),
          sql`${paymentAttempts.state} IN ('provider_verified', 'local_settlement_pending')`,
        ),
      )
      .returning();
    if (claimed) return claimed;
    const [current] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .limit(1);
    if (current?.state === "settled") return current;
    if (current?.state === "settling") throw new Error("payment_settlement_in_progress");
    throw new Error("payment_not_verified");
  });
}

async function settleAttempt(db: AppDatabase, attemptId: string) {
  const attempt = await claimSettlement(db, attemptId);
  if (attempt.state === "settled") return { ok: true, already: true } as const;
  if (
    !attempt.providerReferenceId ||
    attempt.verifiedAmountIrr !== attempt.amountIrr ||
    attempt.provider !== "payping"
  ) {
    await db
      .update(paymentAttempts)
      .set({
        state: "local_settlement_pending",
        reconciliationRequired: true,
        settlementError: "verified_evidence_invalid",
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attemptId));
    throw new Error("payment_reconciliation_required");
  }
  try {
    const result = await captureVerifiedPayment(db, {
      orderId: attempt.orderId,
      idempotencyKey: attempt.idempotencyKey,
      token: attempt.providerReferenceId,
      provider: localSettlementProvider,
      amountIrr: attempt.amountIrr,
    });
    if (!result.ok) throw new Error("local_settlement_rejected");
    await db
      .update(paymentAttempts)
      .set({
        state: "settled",
        reconciliationRequired: false,
        settlementError: null,
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    return result;
  } catch (error) {
    await db
      .update(paymentAttempts)
      .set({
        state: "local_settlement_pending",
        reconciliationRequired: true,
        settlementError:
          error instanceof Error ? error.message.slice(0, 240) : "local_settlement_failed",
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    throw new Error("payment_reconciliation_required");
  }
}

async function parseCallback(request: Request): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_CALLBACK_BYTES) return null;
  const contentType = (request.headers.get("content-type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded" && contentType !== "application/json")
    return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_CALLBACK_BYTES) {
        await reader.cancel("callback_body_too_large");
        return null;
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(body);
  if (contentType === "application/x-www-form-urlencoded")
    return Object.fromEntries(new URLSearchParams(text).entries());
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function recordUnverifiedCallbackFailure(
  db: AppDatabase,
  attemptId: string,
  errorCode: string,
) {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(paymentAttempts)
      .set({
        state: "provider_outcome_unknown",
        reconciliationRequired: true,
        settlementError: `payping_callback_failure_unverified:${errorCode}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attemptId),
          sql`${paymentAttempts.state} IN ('initiated', 'redirect_pending', 'provider_outcome_unknown', 'manual_review')`,
          sql`${paymentAttempts.settlementError} IS DISTINCT FROM ${PAYPING_CANCEL_REQUESTED}`,
          sql`left(coalesce(${paymentAttempts.settlementError}, ''), ${PAYPING_REVERSAL_PREFIX.length}) <> ${PAYPING_REVERSAL_PREFIX}`,
        ),
      )
      .returning();

    if (updated) {
      await writeAudit(tx, {
        actorType: "anonymous",
        action: "payment.callback_failure_unverified",
        entityType: "payment_attempt",
        entityId: attemptId,
        metadata: {
          errorCode,
          state: "provider_outcome_unknown",
          reconciliationRequired: true,
        },
      });
      return updated;
    }

    const [current] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, attemptId))
      .limit(1);
    return current;
  });
}

/** A contradictory late callback is evidence for review, never automatic settlement/reopening. */
async function recordLateTerminalCallback(db: AppDatabase, attemptId: string, reference: number) {
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(paymentAttempts)
      .set({
        reconciliationRequired: true,
        verificationPaymentRefId: sql`coalesce(${paymentAttempts.verificationPaymentRefId}, ${reference})`,
        settlementError: "payping_terminal_callback_unverified",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attemptId),
          sql`${paymentAttempts.state} IN ('failed', 'cancelled', 'expired')`,
        ),
      )
      .returning({ id: paymentAttempts.id });
    if (updated)
      await tx
        .insert(auditLogs)
        .values({
          id: `aud-terminal-callback-${attemptId}`,
          actorType: "anonymous",
          action: "payment.terminal_callback_unverified",
          entityType: "payment_attempt",
          entityId: attemptId,
          metadata: { reconciliationRequired: true },
        })
        .onConflictDoNothing();
  });
}

const CALLBACK_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  vary: "Accept",
};

function callbackJson(body: Record<string, unknown>, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  for (const [key, value] of Object.entries(CALLBACK_HEADERS)) headers.set(key, value);
  return Response.json(body, { ...init, headers });
}

/** Presentation negotiation only; Accept never authorizes or verifies payment. */
function acceptsCallbackHtml(request: Request) {
  const quality = (media: string) =>
    Math.max(
      0,
      ...(request.headers.get("accept") ?? "").split(",").map((part) => {
        const [type, ...parameters] = part.trim().toLowerCase().split(";");
        if (type.trim() !== media) return 0;
        const q = parameters.find((value) => value.trim().startsWith("q="));
        const weight = q === undefined ? 1 : Number(q.trim().slice(2));
        return Number.isFinite(weight) && weight >= 0 && weight <= 1 ? weight : 0;
      }),
    );
  // Wildcards and equal explicit preferences retain the JSON API response.
  return quality("text/html") > quality("application/json");
}

export async function handlePayPingCallback(request: Request) {
  if (request.method !== "POST")
    return callbackJson({ ok: false }, { status: 405, headers: { allow: "POST" } });
  let input = await parseCallback(request);
  if (!input) return callbackJson({ ok: false, message: "callback_rejected" }, { status: 415 });
  if (typeof input.data === "string") {
    try {
      const nested = JSON.parse(input.data);
      if (!nested || typeof nested !== "object" || Array.isArray(nested))
        return callbackJson({ ok: false }, { status: 400 });
      input = { ...input, ...(nested as Record<string, unknown>) };
    } catch {
      return callbackJson({ ok: false }, { status: 400 });
    }
  } else if (input.data && typeof input.data === "object" && !Array.isArray(input.data)) {
    input = { ...input, ...(input.data as Record<string, unknown>) };
  }
  const parsed = callbackSchema.safeParse(input);
  if (
    !parsed.success ||
    parsed.data.status === undefined ||
    !parsed.data.clientRefId ||
    !parsed.data.paymentCode
  ) {
    return callbackJson({ ok: false, message: "callback_rejected" }, { status: 400 });
  }
  if (
    (parsed.data.status === 0 && !parsed.data.errorCode) ||
    (parsed.data.status === 1 && (!parsed.data.paymentRefId || parsed.data.amount === undefined)) ||
    ![0, 1].includes(parsed.data.status)
  ) {
    return callbackJson({ ok: false, message: "callback_rejected" }, { status: 400 });
  }
  const db = await openDb();
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.idempotencyKey, parsed.data.clientRefId),
        eq(paymentAttempts.providerPaymentCode, parsed.data.paymentCode),
      ),
    )
    .limit(1);
  if (
    !attempt ||
    attempt.provider !== "payping" ||
    attempt.amountIrr % 10 !== 0 ||
    (parsed.data.amount !== undefined && attempt.providerAmountToman !== parsed.data.amount)
  )
    return callbackJson({ ok: false, message: "callback_mismatch" }, { status: 400 });
  const respond = async (body: Record<string, unknown>, init: ResponseInit = {}) => {
    if ((init.status ?? 200) < 400 && acceptsCallbackHtml(request)) {
      const [order] = await db
        .select({ publicCode: orders.publicCode })
        .from(orders)
        .where(eq(orders.id, attempt.orderId))
        .limit(1);
      if (order && /^SH-\d{8}-[A-Z0-9]{4}$/.test(order.publicCode)) {
        // Bound to the persisted order, never a request/provider URL or Host.
        // Redirect conveys no success or authorization; order access is rechecked.
        return new Response(null, {
          status: 303,
          headers: {
            ...CALLBACK_HEADERS,
            location: `/order/${encodeURIComponent(order.publicCode)}`,
          },
        });
      }
    }
    return callbackJson(body, init);
  };
  if (await hasPayPingReversalClaim(db, attempt.orderId))
    return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
  if (attempt.state === "settled") return respond({ ok: true, already: true });
  if (["failed", "cancelled", "expired"].includes(attempt.state)) {
    if (parsed.data.status === 1 && parsed.data.paymentRefId)
      await recordLateTerminalCallback(db, attempt.id, parsed.data.paymentRefId);
    return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
  }
  if (parsed.data.status === 1 && parsed.data.paymentRefId) {
    // Persist the bound verification reference before network work. Cancellation
    // must not claim an attempt whose verification is already in flight.
    const [observed] = await db
      .update(paymentAttempts)
      .set({
        verificationPaymentRefId: sql`coalesce(${paymentAttempts.verificationPaymentRefId}, ${parsed.data.paymentRefId})`,
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          sql`${paymentAttempts.state} IN ('redirect_pending', 'provider_outcome_unknown', 'provider_verified', 'manual_review')`,
        ),
      )
      .returning({ state: paymentAttempts.state, error: paymentAttempts.settlementError });
    if (!observed) {
      await recordLateTerminalCallback(db, attempt.id, parsed.data.paymentRefId);
      const [current] = await db
        .select({ state: paymentAttempts.state })
        .from(paymentAttempts)
        .where(eq(paymentAttempts.id, attempt.id))
        .limit(1);
      return current?.state === "settled"
        ? respond({ ok: true, already: true })
        : respond({ ok: false, reconciliationRequired: true }, { status: 202 });
    }
    if (observed.error === PAYPING_CANCEL_REQUESTED || payPingReversalFenced(observed.error))
      return respond({ ok: false, pending: true, reconciliationRequired: true }, { status: 202 });
  }

  if (parsed.data.status === 0) {
    if (!parsed.data.errorCode)
      return callbackJson({ ok: false, message: "callback_rejected" }, { status: 400 });
    await recordUnverifiedCallbackFailure(db, attempt.id, parsed.data.errorCode);
    return respond(
      {
        ok: false,
        pending: true,
        callbackFailureReported: true,
        reconciliationRequired: true,
      },
      { status: 202 },
    );
  }
  if (parsed.data.status !== 1 || !parsed.data.paymentRefId || parsed.data.amount === undefined) {
    return respond({ ok: false, message: "callback_rejected" }, { status: 400 });
  }
  if (attempt.state === "provider_outcome_unknown" && !attempt.providerPaymentCode)
    return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
  let verified: Awaited<ReturnType<typeof verifyPayPingPayment>>;
  try {
    verified = await verifyPayPingPayment(payPingConfig(), {
      amountIrr: attempt.amountIrr,
      paymentCode: parsed.data.paymentCode,
      paymentRefId: parsed.data.paymentRefId,
    });
    if (
      verified.clientRefId !== attempt.idempotencyKey ||
      verified.code !== attempt.providerPaymentCode ||
      verified.amount !== attempt.providerAmountToman
    ) {
      throw new Error("payping_verify_unknown");
    }
  } catch (error) {
    if (
      error instanceof Error &&
      ["payment_reconciliation_required", "payment_settlement_in_progress"].includes(error.message)
    ) {
      return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
    }
    // Any non-explicit rejection (including 202, 408, 429, 5xx, network and
    // unexpected internal errors) must remain recoverable, never be marked failed.
    await db
      .update(paymentAttempts)
      .set({
        state: "provider_outcome_unknown",
        verificationPaymentRefId: parsed.data.paymentRefId,
        reconciliationRequired: true,
        settlementError: "payping_verification_outcome_unknown",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          sql`${paymentAttempts.state} IN ('redirect_pending', 'provider_outcome_unknown', 'manual_review')`,
          sql`left(coalesce(${paymentAttempts.settlementError}, ''), ${PAYPING_REVERSAL_PREFIX.length}) <> ${PAYPING_REVERSAL_PREFIX}`,
        ),
      );
    return respond({ ok: false, pending: true, reconciliationRequired: true }, { status: 202 });
  }

  const [verifiedWrite] = await db
    .update(paymentAttempts)
    .set({
      state: "provider_verified",
      verificationPaymentRefId: verified.paymentRefId,
      providerReferenceId: String(verified.paymentRefId),
      verifiedAmountIrr: attempt.amountIrr,
      verifiedAt: new Date(),
      reconciliationRequired: false,
      settlementError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(paymentAttempts.id, attempt.id),
        sql`${paymentAttempts.state} IN ('redirect_pending', 'provider_outcome_unknown', 'provider_verified', 'manual_review')`,
        sql`${paymentAttempts.settlementError} IS DISTINCT FROM ${PAYPING_CANCEL_REQUESTED}`,
        sql`left(coalesce(${paymentAttempts.settlementError}, ''), ${PAYPING_REVERSAL_PREFIX.length}) <> ${PAYPING_REVERSAL_PREFIX}`,
      ),
    )
    .returning({ id: paymentAttempts.id });
  if (!verifiedWrite) return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
  try {
    await settleAttempt(db, attempt.id);
    return respond({ ok: true });
  } catch {
    // Verification is already persisted. A local settlement failure cannot
    // be misclassified as a provider rejection.
    return respond({ ok: false, reconciliationRequired: true }, { status: 202 });
  }
}

export async function retryPayPingSettlement(attemptId: string) {
  const { db, customer } = await requireCustomer();
  const [row] = await db
    .select({ attempt: paymentAttempts, orderId: orders.id, orderCustomerId: orders.customerId })
    .from(paymentAttempts)
    .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
    .where(and(eq(paymentAttempts.id, attemptId), eq(orders.customerId, customer.id)))
    .limit(1);
  if (
    !row ||
    !payPingAttemptBelongsToCustomer(
      row.attempt.orderId,
      row.orderId,
      row.orderCustomerId,
      customer.id,
    )
  )
    throw new Error("payment_attempt_not_found");
  const attempt = row.attempt;
  if (
    attempt.provider !== "payping" ||
    !attempt.providerReferenceId ||
    attempt.verifiedAmountIrr !== attempt.amountIrr ||
    !attempt.verifiedAt ||
    !["provider_verified", "local_settlement_pending"].includes(attempt.state)
  )
    throw new Error("payment_not_retryable");
  return settleAttempt(db, attempt.id);
}

export async function retryPayPingVerificationAttempt(
  db: AppDatabase,
  attempt: typeof paymentAttempts.$inferSelect,
) {
  if (
    payPingReversalFenced(attempt.settlementError) ||
    (await hasPayPingReversalClaim(db, attempt.orderId)) ||
    attempt.settlementError === PAYPING_CANCEL_REQUESTED ||
    attempt.provider !== "payping" ||
    !["provider_outcome_unknown", "manual_review"].includes(attempt.state) ||
    !attempt.providerPaymentCode ||
    !attempt.verificationPaymentRefId
  ) {
    throw new Error("payment_verification_not_retryable");
  }

  let verified: Awaited<ReturnType<typeof verifyPayPingPayment>>;
  try {
    verified = await verifyPayPingPayment(payPingConfig(), {
      amountIrr: attempt.amountIrr,
      paymentCode: attempt.providerPaymentCode,
      paymentRefId: attempt.verificationPaymentRefId,
    });
    if (
      verified.clientRefId !== attempt.idempotencyKey ||
      verified.code !== attempt.providerPaymentCode ||
      verified.amount !== attempt.providerAmountToman
    ) {
      throw new Error("payping_verify_unknown");
    }
  } catch {
    // Do not infer provider rejection from an HTTP error, malformed response,
    // identifier mismatch, or unexpected runtime exception. Preserve the
    // original attempt for safe reconciliation/retry.
    await db
      .update(paymentAttempts)
      .set({
        state: "provider_outcome_unknown",
        reconciliationRequired: true,
        settlementError: "payping_verification_outcome_unknown",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          sql`${paymentAttempts.state} IN ('provider_outcome_unknown', 'manual_review')`,
          sql`left(coalesce(${paymentAttempts.settlementError}, ''), ${PAYPING_REVERSAL_PREFIX.length}) <> ${PAYPING_REVERSAL_PREFIX}`,
        ),
      );
    throw new Error("payment_verification_outcome_unknown");
  }

  const [verifiedWrite] = await db
    .update(paymentAttempts)
    .set({
      state: "provider_verified",
      providerReferenceId: String(verified.paymentRefId),
      verificationPaymentRefId: verified.paymentRefId,
      verifiedAmountIrr: attempt.amountIrr,
      verifiedAt: new Date(),
      reconciliationRequired: false,
      settlementError: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(paymentAttempts.id, attempt.id),
        sql`${paymentAttempts.state} IN ('provider_outcome_unknown', 'manual_review')`,
        sql`${paymentAttempts.settlementError} IS DISTINCT FROM ${PAYPING_CANCEL_REQUESTED}`,
        sql`left(coalesce(${paymentAttempts.settlementError}, ''), ${PAYPING_REVERSAL_PREFIX.length}) <> ${PAYPING_REVERSAL_PREFIX}`,
      ),
    )
    .returning({ id: paymentAttempts.id });
  if (!verifiedWrite) throw new Error("payment_reconciliation_required");

  // Settlement is intentionally outside the verification catch. A local
  // settlement error cannot be misclassified as a provider rejection.
  return settleAttempt(db, attempt.id);
}

export async function retryPayPingVerification(attemptId: string) {
  const { db, customer } = await requireCustomer();
  const [row] = await db
    .select({ attempt: paymentAttempts, orderId: orders.id, orderCustomerId: orders.customerId })
    .from(paymentAttempts)
    .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
    .where(and(eq(paymentAttempts.id, attemptId), eq(orders.customerId, customer.id)))
    .limit(1);
  if (
    !row ||
    !payPingAttemptBelongsToCustomer(
      row.attempt.orderId,
      row.orderId,
      row.orderCustomerId,
      customer.id,
    )
  )
    throw new Error("payment_attempt_not_found");
  return retryPayPingVerificationAttempt(db, row.attempt);
}

export async function retryPayPingVerificationForAdmin(attemptId: string) {
  const { db } = await requireAdmin("orders.write");
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, attemptId))
    .limit(1);
  if (!attempt) throw new Error("payment_attempt_not_found");
  return retryPayPingVerificationAttempt(db, attempt);
}

export async function retryPayPingSettlementForAdmin(attemptId: string) {
  const { db } = await requireAdmin("orders.write");
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, attemptId))
    .limit(1);
  if (
    !attempt ||
    attempt.provider !== "payping" ||
    !attempt.providerReferenceId ||
    attempt.verifiedAmountIrr !== attempt.amountIrr ||
    !attempt.verifiedAt ||
    !["provider_verified", "local_settlement_pending"].includes(attempt.state)
  ) {
    throw new Error("payment_not_retryable");
  }
  return settleAttempt(db, attempt.id);
}

export async function reviewPayPingUnknownAttempt(
  attemptId: string,
  decision: "manual_review",
  note: string,
) {
  const { db, admin } = await requireAdmin("orders.write");
  const cleanNote = note.trim().slice(0, 500);
  if (cleanNote.length < 10) throw new Error("payment_review_note_required");
  await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(paymentAttempts)
      .where(
        and(
          eq(paymentAttempts.id, attemptId),
          eq(paymentAttempts.state, "provider_outcome_unknown"),
        ),
      )
      .for("update")
      .limit(1);
    if (!attempt) throw new Error("payment_attempt_not_reviewable");
    await tx
      .update(paymentAttempts)
      .set({
        state: decision,
        reconciliationRequired: decision === "manual_review",
        settlementError: cleanNote,
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    await writeAudit(tx, {
      actorType: "admin",
      actorId: admin.id,
      action: "payment.manual_review",
      entityType: "payment_attempt",
      entityId: attempt.id,
      metadata: { decision, note: cleanNote, orderId: attempt.orderId },
    });
  });
  return { ok: true, decision } as const;
}
