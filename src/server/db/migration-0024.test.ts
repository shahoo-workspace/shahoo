import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

async function migrated() {
  const pg = new PGlite();
  await pg.waitReady;
  for (const name of readdirSync(join(root, "migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  }
  return pg;
}

test("checklist #9: order state columns and stock accounting are enforced by the database", async (t) => {
  const pg = await migrated();
  t.after(() => pg.close());
  const base = `insert into orders (id, public_code, full_name, mobile, province, city, address_line, subtotal_irr, total_irr`;
  await pg.exec(`${base}) values ('o-ok', 'SH-OK', 'x', '09120000000', 'p', 'c', 'a', 10, 10)`);
  await assert.rejects(
    pg.exec(
      `${base}, status) values ('o-1', 'SH-1', 'x', '09120000000', 'p', 'c', 'a', 10, 10, 'teleported')`,
    ),
    /orders_status_known/,
  );
  await assert.rejects(
    pg.exec(
      `${base}, payment_status) values ('o-2', 'SH-2', 'x', '09120000000', 'p', 'c', 'a', 10, 10, 'maybe')`,
    ),
    /orders_payment_status_known/,
  );
  await assert.rejects(
    pg.exec(
      `${base}, stock_state) values ('o-3', 'SH-3', 'x', '09120000000', 'p', 'c', 'a', 10, 10, 'lost')`,
    ),
    /orders_stock_state_known/,
  );
  await pg.exec(`
    insert into product_categories (id, slug, name, short_name, is_active) values ('cat', 'c', 'c', 'c', true);
    insert into products (id, category_id, slug, sku, name, status) values ('p', 'cat', 'p', 'P', 'p', 'published');
    insert into product_variants (id, product_id, sku, label, price_irr, status) values ('v', 'p', 'V', 'v', 1000, 'active');
    insert into inventory (variant_id, on_hand, reserved) values ('v', 2, 2);`);
  await assert.rejects(
    pg.exec(`update inventory set reserved = 3 where variant_id = 'v'`),
    /inventory_reserved_within_on_hand/,
  );
  const indexes = await pg.query<{ indexname: string }>(
    `select indexname from pg_indexes where indexname in ('order_items_order_idx','order_events_order_idx','shipping_logs_order_idx','cart_items_variant_idx')`,
  );
  assert.equal(indexes.rows.length, 4);
});

test("checklist #14: audit_logs is append-only for every role", async (t) => {
  const pg = await migrated();
  t.after(() => pg.close());
  await pg.exec(
    `insert into audit_logs (id, actor_type, action, entity_type, entity_id) values ('aud-1', 'system', 'test.event', 'order', 'o-1')`,
  );
  await assert.rejects(
    pg.exec(`update audit_logs set action = 'forged' where id = 'aud-1'`),
    /append-only/,
  );
  await assert.rejects(pg.exec(`delete from audit_logs where id = 'aud-1'`), /append-only/);
  await assert.rejects(pg.exec(`truncate audit_logs`), /append-only/);
  const { rows } = await pg.query<{ action: string }>(
    `select action from audit_logs where id = 'aud-1'`,
  );
  assert.deepEqual(rows, [{ action: "test.event" }]);
  const bootstrap = readFileSync(join(root, "scripts/init-db.sql"), "utf8");
  assert.match(bootstrap, /WHEN c\.relname = 'audit_logs' THEN 'SELECT, INSERT'/);
});

test("checklist #16: admin cancel treats exactly the indexed attempt states as in-flight", async () => {
  const { ACTIVE_PAYMENT_ATTEMPT_STATES } = await import("../offers/admin.ts");
  const sqlText = readFileSync(
    join(root, "migrations/0015_batch_09_manual_review_guard.sql"),
    "utf8",
  );
  const indexed = [
    ...(sqlText.match(/WHERE state IN \(([^)]*)\)/)?.[1] ?? "").matchAll(/'([a-z_]+)'/g),
  ]
    .map((m) => m[1])
    .sort();
  assert.deepEqual([...ACTIVE_PAYMENT_ATTEMPT_STATES].sort(), indexed);
  const source = readFileSync(join(root, "src/server/offers/admin.ts"), "utf8");
  assert.match(source, /payment_in_flight/);
  assert.match(source, /eq\(orders\.paymentStatus, "unpaid"\)/);
});
