/**
 * Provider-neutral online payment lifecycle (Zarinpal, Zibal, sandbox, and any
 * future gateway implementing PaymentGateway). PayPing keeps its dedicated,
 * already-audited lifecycle in payping-lifecycle.ts.
 *
 * State machine on payment_attempts (shared with PayPing):
 *   initiated -> redirect_pending -> provider_verified -> settling -> settled
 *                       |                  \-> local_settlement_pending (retryable)
 *                       |-> failed   (gateway explicitly said "not paid")
 *                       |-> expired  (customer never reached the bank, or sandbox deadline)
 *                       \-> provider_outcome_unknown (needs re-verify / reconciliation)
 *
 * Invariants:
 *  - One active attempt per order (DB partial unique index).
 *  - An order becomes paid only through captureVerifiedPayment after verify() said
 *    "verified" for the exact stored amount and payment code.
 *  - Unknown outcomes are never downgraded to failures.
 *  - Interrupted or ambiguous intent creation remains unknown until reconciled.
 */
import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../auth/audit.ts";
import type { AppDatabase } from "../db/client.ts";
import { isIdempotencyConflict } from "../db/sql-error.ts";
import { orders, paymentAttempts } from "../db/schema.ts";
import { gatewayCallbackUrl, resolveGatewayByKey, type PaymentGateway } from "./gateways/index.ts";
import { GatewayOutcomeUnknown, GatewayRequestRejected } from "./gateways/types.ts";
import { payPingAttemptBlocksNew, payPingOrderPayable } from "./payping.ts";
import { hasPayPingReversalClaim } from "./reversal-claim.ts";
import { captureVerifiedPayment, type PaymentProvider } from "./service.ts";

type Attempt = typeof paymentAttempts.$inferSelect;

const SETTLEMENT_LEASE_MS = 5 * 60 * 1000;
const REDIRECT_GRACE_MS = 20 * 60 * 1000;
const MAX_CALLBACK_BYTES = 16 * 1024;
const VERIFIABLE = ["redirect_pending", "provider_outcome_unknown", "manual_review"] as const;
const SETTLEABLE = ["provider_verified", "local_settlement_pending"] as const;
const GENERIC_PROVIDERS = ["zarinpal", "zibal", "sandbox"] as const;

export function gatewayAttemptCanResume(
  attempt: Pick<
    Attempt,
    | "provider"
    | "state"
    | "amountIrr"
    | "providerPaymentCode"
    | "reconciliationRequired"
    | "verifiedAt"
    | "providerReferenceId"
    | "expiresAt"
  >,
  provider: string,
  amountIrr: number,
  now = Date.now(),
): boolean {
  return (
    attempt.provider === provider &&
    attempt.state === "redirect_pending" &&
    attempt.amountIrr === amountIrr &&
    Boolean(attempt.providerPaymentCode) &&
    !attempt.reconciliationRequired &&
    !attempt.verifiedAt &&
    !attempt.providerReferenceId &&
    attempt.expiresAt !== null &&
    new Date(attempt.expiresAt).getTime() > now
  );
}

function callbackUrlFor(gateway: PaymentGateway): string {
  const sandbox = gateway.key === "sandbox" || gateway.label.includes("آزمایشی");
  const url = gatewayCallbackUrl(gateway.key, process.env, sandbox);
  if (!url) throw new Error("payment_disabled");
  return url;
}

// ------------------------------------------------------------------ initiate
export async function initiateGatewayPaymentForCustomer(
  db: AppDatabase,
  gateway: PaymentGateway,
  customerId: string,
  orderId: string,
  idempotencyKey: string,
) {
  if (!z.string().uuid().safeParse(idempotencyKey).success) throw new Error("payment_key_invalid");
  const callbackUrl = callbackUrlFor(gateway);
  const prepared = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .for("update")
      .limit(1);
    if (!order) throw new Error("order_not_found");
    if (!payPingOrderPayable(order)) throw new Error("order_not_payable");
    const [existing] = await tx
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.idempotencyKey, idempotencyKey))
      .limit(1);
    if (
      existing &&
      (existing.orderId !== order.id ||
        existing.amountIrr !== order.totalIrr ||
        existing.provider !== gateway.key)
    )
      throw new Error("payment_key_conflict");
    if (existing) {
      if (!gatewayAttemptCanResume(existing, gateway.key, order.totalIrr))
        throw new Error("payment_reconciliation_required");
      return {
        order,
        attemptId: existing.id,
        redirectUrl: gateway.redirectUrl(existing.providerPaymentCode!),
      };
    }
    const blockers = (
      await tx.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, order.id))
    ).filter(payPingAttemptBlocksNew);
    if (blockers.length) {
      const active = blockers[0];
      if (blockers.length !== 1 || !gatewayAttemptCanResume(active, gateway.key, order.totalIrr))
        throw new Error("payment_reconciliation_required");
      return {
        order,
        attemptId: active.id,
        redirectUrl: gateway.redirectUrl(active.providerPaymentCode!),
      };
    }
    const attemptId = `patt-${crypto.randomUUID()}`;
    await tx.insert(paymentAttempts).values({
      id: attemptId,
      orderId: order.id,
      provider: gateway.key,
      amountIrr: order.totalIrr,
      providerAmountToman: Math.floor(order.totalIrr / 10),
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
      metadata: { orderId: order.id, provider: gateway.key },
    });
    return { order, attemptId, redirectUrl: null as string | null };
  });
  if (prepared.redirectUrl)
    return { attemptId: prepared.attemptId, redirectUrl: prepared.redirectUrl };
  const { order, attemptId } = prepared;

  let intent: Awaited<ReturnType<PaymentGateway["createIntent"]>>;
  try {
    intent = await gateway.createIntent({
      amountIrr: order.totalIrr,
      clientRefId: idempotencyKey,
      description: `سفارش ${order.publicCode} - شاهو`,
      callbackUrl,
      mobile: order.mobile,
      orderCode: order.publicCode,
    });
  } catch (error) {
    // A lost response does not prove that the provider created no intent.
    const rejected = error instanceof GatewayRequestRejected;
    const code =
      error instanceof GatewayRequestRejected || error instanceof GatewayOutcomeUnknown
        ? error.message
        : "gateway_intent_failed";
    await db
      .update(paymentAttempts)
      .set({
        state: rejected ? "failed" : "provider_outcome_unknown",
        reconciliationRequired: !rejected,
        settlementError: code.slice(0, 240),
        updatedAt: new Date(),
      })
      .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.state, "initiated")));
    throw new Error("payment_gateway_unavailable");
  }
  const ready = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
      .for("update")
      .limit(1);
    const payable = Boolean(
      current && payPingOrderPayable(current) && current.totalIrr === order.totalIrr,
    );
    const [updated] = await tx
      .update(paymentAttempts)
      .set({
        providerPaymentCode: intent.paymentCode,
        providerRequestRef: idempotencyKey,
        // Not yet redirected: an expired hold closes the attempt without any money risk.
        state: payable ? "redirect_pending" : "expired",
        reconciliationRequired: false,
        settlementError: payable ? null : "payment_hold_expired_during_initiation",
        updatedAt: new Date(),
      })
      .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.state, "initiated")))
      .returning({ id: paymentAttempts.id });
    return payable && Boolean(updated);
  });
  if (!ready) throw new Error("order_not_payable");
  return { attemptId, redirectUrl: intent.redirectUrl };
}

// ------------------------------------------------------------------ settle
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
        and(eq(paymentAttempts.id, attemptId), inArray(paymentAttempts.state, [...SETTLEABLE])),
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

export async function settleGatewayAttempt(db: AppDatabase, attemptId: string) {
  const attempt = await claimSettlement(db, attemptId);
  if (attempt.state === "settled") return { ok: true, already: true } as const;
  // An expired worker may finish after a replacement has claimed the lease.
  // It must not overwrite that claim (or turn a settled attempt back to pending).
  const leaseMatches = and(
    eq(paymentAttempts.id, attempt.id),
    eq(paymentAttempts.state, "settling"),
    eq(paymentAttempts.updatedAt, attempt.updatedAt),
  );
  if (
    !attempt.providerReferenceId ||
    attempt.verifiedAmountIrr !== attempt.amountIrr ||
    !(GENERIC_PROVIDERS as readonly string[]).includes(attempt.provider)
  ) {
    await db
      .update(paymentAttempts)
      .set({
        state: "local_settlement_pending",
        reconciliationRequired: true,
        settlementError: "verified_evidence_invalid",
        updatedAt: new Date(),
      })
      .where(leaseMatches);
    throw new Error("payment_reconciliation_required");
  }
  // Evidence was verified with the gateway already; this provider only replays it locally.
  const local: PaymentProvider = {
    key: attempt.provider as PaymentProvider["key"],
    configured: () => true,
    async createIntent() {
      return { authority: attempt.providerPaymentCode };
    },
    async verify() {
      return { ok: true, referenceId: attempt.providerReferenceId! };
    },
  };
  try {
    const result = await captureVerifiedPayment(db, {
      orderId: attempt.orderId,
      idempotencyKey: attempt.idempotencyKey,
      token: attempt.providerReferenceId,
      provider: local,
      amountIrr: attempt.amountIrr,
    });
    if (!result.ok) throw new Error(`local_settlement_rejected:${result.message}`);
    await db
      .update(paymentAttempts)
      .set({
        state: "settled",
        reconciliationRequired: false,
        settlementError: null,
        updatedAt: new Date(),
      })
      .where(leaseMatches);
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
      .where(leaseMatches);
    throw new Error("payment_reconciliation_required");
  }
}

// ------------------------------------------------------------------ verify
export type VerifyOutcome = "settled" | "failed" | "unknown" | "reconciliation";

/** Verify with the gateway and settle. Safe to call repeatedly (callback, worker, admin). */
export async function verifyAndSettleGatewayAttempt(
  db: AppDatabase,
  gateway: PaymentGateway,
  attempt: Attempt,
  evidence?: string,
): Promise<VerifyOutcome> {
  if (attempt.provider !== gateway.key || !attempt.providerPaymentCode) return "reconciliation";
  if (attempt.state === "settled") return "settled";
  if (await hasPayPingReversalClaim(db, attempt.orderId)) return "reconciliation";
  if ((SETTLEABLE as readonly string[]).includes(attempt.state) || attempt.state === "settling") {
    try {
      await settleGatewayAttempt(db, attempt.id);
      return "settled";
    } catch {
      return "reconciliation";
    }
  }
  const terminal = ["failed", "cancelled", "expired"].includes(attempt.state);
  if (!terminal && !(VERIFIABLE as readonly string[]).includes(attempt.state))
    return "reconciliation";

  let result: Awaited<ReturnType<PaymentGateway["verify"]>>;
  try {
    result = await gateway.verify({
      amountIrr: attempt.amountIrr,
      paymentCode: attempt.providerPaymentCode,
      evidence,
    });
  } catch (error) {
    if (!terminal) {
      await db
        .update(paymentAttempts)
        .set({
          state: "provider_outcome_unknown",
          reconciliationRequired: true,
          settlementError: (error instanceof Error
            ? error.message
            : "gateway_verify_unknown"
          ).slice(0, 240),
          updatedAt: new Date(),
        })
        .where(
          and(eq(paymentAttempts.id, attempt.id), inArray(paymentAttempts.state, [...VERIFIABLE])),
        );
    }
    return "unknown";
  }

  if (result.status === "rejected") {
    if (terminal) return "failed";
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(paymentAttempts)
        .set({
          state: "failed",
          reconciliationRequired: false,
          settlementError: result.code.slice(0, 240),
          updatedAt: new Date(),
        })
        .where(
          and(eq(paymentAttempts.id, attempt.id), inArray(paymentAttempts.state, [...VERIFIABLE])),
        )
        .returning({ id: paymentAttempts.id });
      if (updated)
        await writeAudit(tx, {
          actorType: "system",
          action: "payment.failed",
          entityType: "payment_attempt",
          entityId: attempt.id,
          metadata: { provider: gateway.key, code: result.code },
        });
    });
    return "failed";
  }

  if (result.amountIrr !== attempt.amountIrr) {
    await db
      .update(paymentAttempts)
      .set({
        state: "provider_outcome_unknown",
        reconciliationRequired: true,
        settlementError: "gateway_amount_mismatch",
        updatedAt: new Date(),
      })
      .where(
        and(eq(paymentAttempts.id, attempt.id), inArray(paymentAttempts.state, [...VERIFIABLE])),
      );
    return "reconciliation";
  }
  try {
    const [written] = await db
      .update(paymentAttempts)
      .set({
        state: "provider_verified",
        providerReferenceId: result.referenceId,
        verifiedAmountIrr: attempt.amountIrr,
        verifiedAt: new Date(),
        reconciliationRequired: terminal,
        settlementError: terminal ? "late_verified_after_terminal_state" : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          inArray(paymentAttempts.state, [...VERIFIABLE, "failed", "cancelled", "expired"]),
        ),
      )
      .returning({ id: paymentAttempts.id });
    if (!written) return "reconciliation";
  } catch (error) {
    // e.g. a newer attempt for the same order now holds the single active slot.
    if (
      !isIdempotencyConflict(error) &&
      !(error instanceof Error && /unique|duplicate/i.test(error.message))
    )
      throw error;
    await db
      .update(paymentAttempts)
      .set({
        reconciliationRequired: true,
        settlementError: `late_verified:${result.referenceId}`.slice(0, 240),
        updatedAt: new Date(),
      })
      .where(eq(paymentAttempts.id, attempt.id));
    return "reconciliation";
  }
  await db.transaction(async (tx) =>
    writeAudit(tx, {
      actorType: "system",
      action: "payment.provider_verified",
      entityType: "payment_attempt",
      entityId: attempt.id,
      metadata: { provider: gateway.key },
    }),
  );
  try {
    await settleGatewayAttempt(db, attempt.id);
    return "settled";
  } catch {
    return "reconciliation";
  }
}

// ------------------------------------------------------------------ callback
async function callbackParams(request: Request): Promise<Record<string, string> | null> {
  const params: Record<string, string> = {};
  const url = new URL(request.url);
  for (const [key, value] of url.searchParams)
    if (key.length <= 40) params[key] = value.slice(0, 200);
  if (request.method === "POST") {
    const declared = request.headers.get("content-length");
    if (
      declared !== null &&
      (!/^\d+$/.test(declared.trim()) || Number(declared) > MAX_CALLBACK_BYTES)
    )
      return null;
    const type = (request.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      if (reader)
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_CALLBACK_BYTES) {
            await reader.cancel().catch(() => undefined);
            return null;
          }
          chunks.push(value);
        }
    } catch {
      await reader?.cancel().catch(() => undefined);
      return null;
    } finally {
      reader?.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder().decode(bytes);
    if (type === "application/x-www-form-urlencoded")
      for (const [key, value] of new URLSearchParams(text)) params[key] = value.slice(0, 200);
    else if (type === "application/json") {
      try {
        const body = JSON.parse(text);
        if (body && typeof body === "object" && !Array.isArray(body))
          for (const [key, value] of Object.entries(body))
            if (typeof value === "string" || typeof value === "number")
              params[key] = String(value).slice(0, 200);
      } catch {
        return null;
      }
    }
  }
  return params;
}

const NO_STORE = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

/** Browser returns from the bank via GET (Zarinpal/Zibal) or POST. Always ends on the order page. */
export async function handleGatewayCallback(
  request: Request,
  providerKey: string,
  openDatabase: () => Promise<AppDatabase>,
) {
  if (request.method !== "GET" && request.method !== "POST")
    return Response.json(
      { ok: false },
      { status: 405, headers: { ...NO_STORE, allow: "GET, POST" } },
    );
  const gateway = resolveGatewayByKey(providerKey);
  if (!gateway)
    return Response.json(
      { ok: false, message: "gateway_disabled" },
      { status: 404, headers: NO_STORE },
    );
  const params = await callbackParams(request);
  const parsed = params ? gateway.parseCallback(params) : null;
  if (!parsed)
    return Response.json(
      { ok: false, message: "callback_rejected" },
      { status: 400, headers: NO_STORE },
    );
  const db = await openDatabase();
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.provider, gateway.key),
        eq(paymentAttempts.providerPaymentCode, parsed.paymentCode),
      ),
    )
    .limit(1);
  if (!attempt)
    return Response.json(
      { ok: false, message: "callback_mismatch" },
      { status: 400, headers: NO_STORE },
    );
  // The reported outcome is a hint only; verification decides.
  const outcome = await verifyAndSettleGatewayAttempt(db, gateway, attempt, parsed.evidence);
  const [order] = await db
    .select({ publicCode: orders.publicCode })
    .from(orders)
    .where(eq(orders.id, attempt.orderId))
    .limit(1);
  if (!order || !/^SH-\d{8}-[A-Z0-9]{4}$/.test(order.publicCode))
    return Response.json({ ok: outcome === "settled", outcome }, { headers: NO_STORE });
  return new Response(null, {
    status: 303,
    headers: { ...NO_STORE, location: `/order/${encodeURIComponent(order.publicCode)}` },
  });
}

// ------------------------------------------------------------------ worker
/**
 * Bounded reconciliation for generic gateways (run by the maintenance worker):
 *  - verified-but-unsettled attempts are settled again;
 *  - unknown outcomes and abandoned redirects (past hold + grace) are re-verified
 *    with the gateway, which closes them as failed or settles them;
 *  - sandbox redirects that can never be verified are closed as expired, and so
 *    is a sandbox attempt left in provider_outcome_unknown (e.g. by a forged or
 *    damaged callback) once its hold and grace have passed: the sandbox moves no
 *    money, and an open attempt would block cancelling the order forever (T22).
 */
export async function reconcileGatewayAttempts(
  db: AppDatabase,
  now = Date.now(),
  deadline = Date.now() + 60_000,
) {
  const summary = { checked: 0, settled: 0, failed: 0, unknown: 0, expired: 0 };
  const candidates = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        inArray(paymentAttempts.provider, [...GENERIC_PROVIDERS]),
        or(
          inArray(paymentAttempts.state, [
            ...SETTLEABLE,
            "provider_outcome_unknown",
            "initiated",
            "settling",
          ]),
          and(
            eq(paymentAttempts.state, "redirect_pending"),
            lt(paymentAttempts.expiresAt, new Date(now - REDIRECT_GRACE_MS)),
          ),
        ),
        sql`${paymentAttempts.updatedAt} < ${new Date(now - 60_000)}`,
      ),
    )
    .orderBy(asc(paymentAttempts.updatedAt))
    .limit(20);
  for (const attempt of candidates) {
    if (Date.now() + 12_000 > deadline) break;
    summary.checked++;
    if (attempt.state === "initiated") {
      if (new Date(attempt.updatedAt).getTime() > now - SETTLEMENT_LEASE_MS) continue;
      await db
        .update(paymentAttempts)
        .set({
          state: "provider_outcome_unknown",
          reconciliationRequired: true,
          settlementError: "initiation_interrupted",
          updatedAt: new Date(now),
        })
        .where(
          and(
            eq(paymentAttempts.id, attempt.id),
            eq(paymentAttempts.state, "initiated"),
            lt(paymentAttempts.updatedAt, new Date(now - SETTLEMENT_LEASE_MS)),
          ),
        );
      summary.unknown++;
      continue;
    }
    const gateway = resolveGatewayByKey(attempt.provider);
    if (!gateway) continue;
    if (!gateway.canReverifyWithoutCallback && attempt.state === "redirect_pending") {
      const [closed] = await db
        .update(paymentAttempts)
        .set({
          state: "expired",
          reconciliationRequired: false,
          settlementError: "sandbox_redirect_abandoned",
          updatedAt: new Date(now),
        })
        .where(
          and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.state, "redirect_pending")),
        )
        .returning({ id: paymentAttempts.id });
      if (closed) summary.expired++;
      continue;
    }
    const pastGrace =
      attempt.expiresAt !== null && new Date(attempt.expiresAt).getTime() < now - REDIRECT_GRACE_MS;
    if (
      !gateway.canReverifyWithoutCallback &&
      attempt.state === "provider_outcome_unknown" &&
      pastGrace
    ) {
      const [closed] = await db
        .update(paymentAttempts)
        .set({
          state: "expired",
          reconciliationRequired: false,
          settlementError: "sandbox_outcome_unknown_closed",
          updatedAt: new Date(now),
        })
        .where(
          and(
            eq(paymentAttempts.id, attempt.id),
            eq(paymentAttempts.state, "provider_outcome_unknown"),
          ),
        )
        .returning({ id: paymentAttempts.id });
      if (closed) summary.expired++;
      continue;
    }
    if (
      !gateway.canReverifyWithoutCallback &&
      !(SETTLEABLE as readonly string[]).includes(attempt.state) &&
      attempt.state !== "settling"
    )
      continue;
    const outcome = await verifyAndSettleGatewayAttempt(db, gateway, attempt);
    if (outcome === "settled") summary.settled++;
    else if (outcome === "failed") summary.failed++;
    else summary.unknown++;
  }
  return summary;
}
