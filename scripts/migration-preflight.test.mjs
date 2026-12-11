import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pendingMigrations } from "./migration-plan.mjs";
import { runPreflight } from "./migration-preflight-checks.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();

async function databaseAt(last) {
  const pg = new PGlite();
  const applied = [];
  for (const name of files) {
    if (name > last) break;
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
    applied.push(name);
  }
  return { pg, pending: pendingMigrations(files, applied).map((entry) => entry.name) };
}

test("T12: preflight from 0019 passes on clean data and the pending list ends at the newest migration", async () => {
  const { pg, pending } = await databaseAt("0019_shipping_address_snapshots.sql");
  assert.equal(pending[0], "0020_oil_product_links.sql");
  assert.equal(pending.at(-1), files.at(-1));
  const report = await runPreflight((sql) => pg.query(sql), pending);
  assert.equal(report.ok, true);
  assert.equal(report.writersStopped, true);
  assert.equal(report.results.length, 8);
});

test("T12: preflight reports counts that would block 0021 and 0024, without row contents", async () => {
  const { pg, pending } = await databaseAt("0019_shipping_address_snapshots.sql");
  await pg.exec(`
    insert into product_categories (id, slug, name, short_name) values ('c', 'c', 'c', 'c');
    insert into products (id, category_id, slug, sku, name) values ('p', 'c', 'p', 'P', 'p');
    insert into product_variants (id, product_id, sku, label, price_irr) values ('v', 'p', 'V', 'v', 1);
    insert into inventory (variant_id, on_hand, reserved) values ('v', 1, 5);
    insert into orders (id, public_code, status, payment_status, stock_state, full_name, mobile, province, city, address_line, subtotal_irr, total_irr)
      values ('o', 'SH-20261207-AAAA', 'weird', 'unpaid', 'held', 'n', '09120000000', 'p', 'c', 'addr line', -5, -5);
  `);
  const report = await runPreflight((sql) => pg.query(sql), pending);
  assert.equal(report.ok, false);
  const blocked = Object.fromEntries(report.blocked.map((row) => [row.label, row.count]));
  assert.deepEqual(blocked, {
    "orders with a negative amount": 1,
    "orders with an unknown status": 1,
    "inventory rows with reserved > on hand": 1,
  });
});

test("T12: nothing to check once everything is applied", async () => {
  const { pg, pending } = await databaseAt(files.at(-1));
  assert.deepEqual(pending, []);
  assert.deepEqual((await runPreflight((sql) => pg.query(sql), pending)).results, []);
});
