import { and, asc, count, eq, ilike, inArray, lt, notExists, or, sql } from "drizzle-orm";
import type { AppDatabase } from "../db/client.ts";
import { opsDiagnostics, orders, paymentAttempts } from "../db/schema.ts";

const PAGE = 20;
const LEASE_MS = 5 * 60_000;
export const RECONCILIATION_AGE_MS = 30 * 60_000;

export function needsReview(now: number) {
  return or(
    eq(paymentAttempts.reconciliationRequired, true),
    inArray(paymentAttempts.state, [
      "provider_outcome_unknown",
      "manual_review",
      "provider_verified",
      "local_settlement_pending",
    ]),
    and(
      inArray(paymentAttempts.state, ["initiated", "settling"]),
      lt(paymentAttempts.updatedAt, new Date(now - LEASE_MS)),
    ),
    and(
      eq(paymentAttempts.state, "redirect_pending"),
      lt(paymentAttempts.expiresAt, new Date(now)),
    ),
  );
}

/** Internal reader. Public callers must enforce orders.read + orders.write. */
export async function paymentReconciliationQueue(
  db: AppDatabase,
  query = "",
  page = 1,
  now = Date.now(),
) {
  const q = query.trim().slice(0, 80);
  const pattern = `%${q.replace(/[\\%_]/g, "")}%`;
  const where = and(
    needsReview(now),
    q ? or(ilike(orders.publicCode, pattern), ilike(paymentAttempts.id, pattern)) : undefined,
  );
  const [totalRow] = await db
    .select({ n: count() })
    .from(paymentAttempts)
    .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
    .where(where);
  const total = Number(totalRow?.n ?? 0);
  const pages = Math.min(500, Math.max(1, Math.ceil(total / PAGE)));
  const safePage = Math.min(pages, Number.isSafeInteger(page) && page > 0 ? page : 1);
  const rows = await db
    .select({
      id: paymentAttempts.id,
      publicCode: orders.publicCode,
      amountIrr: paymentAttempts.amountIrr,
      state: paymentAttempts.state,
      createdAt: paymentAttempts.createdAt,
    })
    .from(paymentAttempts)
    .innerJoin(orders, eq(orders.id, paymentAttempts.orderId))
    .where(where)
    .orderBy(asc(paymentAttempts.createdAt), asc(paymentAttempts.id))
    .limit(PAGE)
    .offset((safePage - 1) * PAGE);
  return {
    q,
    page: safePage,
    pages,
    total,
    rows: rows.map((row) => ({
      id: row.id,
      publicCode: row.publicCode,
      amountIrr: row.amountIrr,
      category: ["provider_verified", "local_settlement_pending", "settling"].includes(row.state)
        ? ("settlement" as const)
        : ("verification" as const),
      ageMinutes: Math.max(0, Math.floor((now - new Date(row.createdAt).getTime()) / 60_000)),
    })),
  };
}

/** Bounded internal diagnostics, not external email/SMS delivery or financial action.
 * Stable primary keys deduplicate concurrent workers and avoid starving later rows. */
export async function recordPaymentReconciliationAlerts(db: AppDatabase, now = Date.now()) {
  const newKey = sql<string>`'pay-recon:new:' || ${paymentAttempts.id}`;
  const staleKey = sql<string>`'pay-recon:aged:' || ${paymentAttempts.id}`;
  const newMissing = notExists(
    db.select({ id: opsDiagnostics.id }).from(opsDiagnostics).where(eq(opsDiagnostics.id, newKey)),
  );
  const agedMissing = and(
    lt(paymentAttempts.createdAt, new Date(now - RECONCILIATION_AGE_MS)),
    notExists(
      db
        .select({ id: opsDiagnostics.id })
        .from(opsDiagnostics)
        .where(eq(opsDiagnostics.id, staleKey)),
    ),
  );
  const candidates = await db
    .select({ id: paymentAttempts.id, createdAt: paymentAttempts.createdAt })
    .from(paymentAttempts)
    .where(and(needsReview(now), or(newMissing, agedMissing)))
    .orderBy(asc(paymentAttempts.createdAt), asc(paymentAttempts.id))
    .limit(100);
  let recorded = 0;
  for (const candidate of candidates) {
    // Re-check the condition in INSERT SELECT: a concurrently resolved attempt
    // must not produce a new diagnostic based only on the earlier snapshot.
    for (const aged of [false, true]) {
      if (aged && new Date(candidate.createdAt).getTime() >= now - RECONCILIATION_AGE_MS) continue;
      const id = `pay-recon:${aged ? "aged" : "new"}:${candidate.id}`;
      const inserted = await db
        .insert(opsDiagnostics)
        .select(
          db
            .select({
              id: sql<string>`${id}`.as("id"),
              kind: sql<string>`'payment.reconciliation'`.as("kind"),
              entityType: sql<string>`'payment_attempt'`.as("entity_type"),
              entityId: paymentAttempts.id,
              message:
                sql<string>`${aged ? "هشدار تأخیر: تلاش پرداخت با عمر بیش از ۳۰ دقیقه همچنان نیازمند بررسی است." : "تلاش پرداخت نیازمند تطبیق مالی است؛ صف سفارش‌ها را بررسی کنید."}`.as(
                  "message",
                ),
              metadata: sql<
                Record<string, unknown>
              >`jsonb_build_object('stage', ${aged ? "aged" : "new"}::text)`.as("metadata"),
              createdAt: sql<Date>`${new Date(now).toISOString()}::timestamptz`.as("created_at"),
            })
            .from(paymentAttempts)
            .where(and(eq(paymentAttempts.id, candidate.id), needsReview(now))),
        )
        .onConflictDoNothing()
        .returning({ id: opsDiagnostics.id });
      recorded += inserted.length;
    }
  }
  return recorded;
}
