// @ts-check
/**
 * Read-only data checks for migrations that refuse to run on bad rows (T12).
 * Each query mirrors the migration's own preflight and returns only a count —
 * never row contents. `needs` lists tables that must exist for the check.
 */

/** @type {Record<string, { reason: string, needs: string[], checks: { label: string, sql: string }[], writersStopped?: boolean }>} */
export const MIGRATION_PREFLIGHT = {
  "0021_order_payment_scalar_bounds.sql": {
    reason:
      "aborts on negative money or non-positive line quantity; takes ACCESS EXCLUSIVE NOWAIT locks",
    needs: ["orders", "order_items", "payments", "payment_attempts"],
    writersStopped: true,
    checks: [
      {
        label: "orders with a negative amount",
        sql: "SELECT count(*)::int AS n FROM orders WHERE subtotal_irr < 0 OR discount_irr < 0 OR shipping_irr < 0 OR total_irr < 0",
      },
      {
        label: "order lines with quantity <= 0 or a negative price",
        sql: "SELECT count(*)::int AS n FROM order_items WHERE quantity <= 0 OR unit_price_irr < 0 OR line_total_irr < 0",
      },
      {
        label: "payments with a negative amount",
        sql: "SELECT count(*)::int AS n FROM payments WHERE amount_irr < 0",
      },
      {
        label: "payment attempts with a negative amount",
        sql: "SELECT count(*)::int AS n FROM payment_attempts WHERE amount_irr < 0 OR provider_amount_toman < 0 OR verified_amount_irr < 0",
      },
    ],
  },
  "0024_integrity_indexes.sql": {
    reason: "aborts on unknown order/payment/stock states or reserved > on hand",
    needs: ["orders", "inventory"],
    checks: [
      {
        label: "orders with an unknown status",
        sql: "SELECT count(*)::int AS n FROM orders WHERE status NOT IN ('pending','awaiting_payment','pending_payment','paid','processing','ready_to_ship','shipped','handed_to_carrier','delivered','cancelled','returned','refunded','refund_recorded','partially_refunded','partial_refund_recorded','expired')",
      },
      {
        label: "orders with an unknown payment status",
        sql: "SELECT count(*)::int AS n FROM orders WHERE payment_status NOT IN ('unpaid','pending','pending_payment','verified','paid','failed','expired','refund_recorded','partial_refund_recorded','refunded','partially_refunded')",
      },
      {
        label: "orders with an unknown stock state",
        sql: "SELECT count(*)::int AS n FROM orders WHERE stock_state NOT IN ('held','captured','released','restocked')",
      },
      {
        label: "inventory rows with reserved > on hand",
        sql: "SELECT count(*)::int AS n FROM inventory WHERE reserved > on_hand",
      },
    ],
  },
};

/**
 * Run the checks for the pending migrations.
 * @param {(sql: string) => Promise<{ rows: any[] }>} query
 * @param {string[]} pending  pending migration file names, in apply order
 */
export async function runPreflight(query, pending) {
  /** @type {{ migration: string, label: string, count: number | null, note?: string }[]} */
  const results = [];
  let writersStopped = false;
  for (const name of pending) {
    const spec = MIGRATION_PREFLIGHT[name];
    if (!spec) continue;
    if (spec.writersStopped) writersStopped = true;
    const missing = [];
    for (const table of spec.needs) {
      const { rows } = await query(`SELECT to_regclass('public.${table}') IS NOT NULL AS ok`);
      if (!rows[0]?.ok) missing.push(table);
    }
    if (missing.length) {
      results.push({
        migration: name,
        label: `skipped: tables not present yet (${missing.join(", ")})`,
        count: null,
      });
      continue;
    }
    for (const check of spec.checks) {
      const { rows } = await query(check.sql);
      results.push({ migration: name, label: check.label, count: Number(rows[0]?.n ?? 0) });
    }
  }
  const blocked = results.filter((row) => (row.count ?? 0) > 0);
  return { results, blocked, writersStopped, ok: blocked.length === 0 };
}
