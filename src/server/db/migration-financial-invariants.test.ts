import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

const dir = new URL("../../../migrations/", import.meta.url);
const migration = "0021_order_payment_scalar_bounds.sql";
const sql = readFileSync(new URL(migration, dir), "utf8");
const checks = [
  "orders_money_nonnegative",
  "order_items_quantity_positive",
  "order_items_money_nonnegative",
  "payments_amount_nonnegative",
  "payment_attempts_money_nonnegative",
];
const qualified = checks.map((name) => `'${name}'`).join(",");

function target(raw: string, mode: string | undefined) {
  const url = new URL(raw);
  if (
    mode !== "test" ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/shahoo_test" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "invariant tests require test mode and a loopback shahoo_test URL without overrides",
    );
  }
  return url;
}

async function fixture(t: TestContext) {
  const raw = process.env.SHAHOO_INVARIANT_TEST_POSTGRES_URL;
  let db: PGlite | pg.Client;
  let peer: (() => Promise<pg.Client>) | undefined;
  if (raw) {
    const base = target(raw, process.env.NODE_ENV);
    const name = `shahoo_invariant_${randomUUID().replaceAll("-", "")}`;
    base.pathname = "/postgres";
    const admin = new pg.Client({
      connectionString: base.toString(),
      connectionTimeoutMillis: 10_000,
    });
    base.pathname = `/${name}`;
    const client = new pg.Client({
      connectionString: base.toString(),
      connectionTimeoutMillis: 10_000,
    });
    let created = false;
    const peers: pg.Client[] = [];
    t.after(async () => {
      try {
        for (const connection of peers) await connection.end();
        await client?.end();
      } finally {
        try {
          if (created) await admin.query(`DROP DATABASE "${name}"`);
        } finally {
          await admin.end();
        }
      }
    });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await client.connect();
    db = client;
    peer = async () => {
      const connection = new pg.Client({
        connectionString: base.toString(),
        connectionTimeoutMillis: 10_000,
      });
      peers.push(connection);
      await connection.connect();
      return connection;
    };
    t.diagnostic(
      "disposable real PostgreSQL, repository migrations only; source database not read or cloned",
    );
  } else {
    db = new PGlite();
    t.after(() => (db as PGlite).close());
    t.diagnostic("private in-memory PGlite; not PostgreSQL concurrency or Production evidence");
  }
  const exec = async (text: string) => {
    if (db instanceof PGlite) await db.exec(text);
    else await db.query(text);
  };
  const query = async (text: string) =>
    db instanceof PGlite
      ? await db.query<Record<string, unknown>>(text)
      : await db.query<Record<string, unknown>>(text);
  const baseline = readdirSync(dir)
    .filter((name) => name.endsWith(".sql") && name < migration)
    .sort();
  for (const name of baseline) await exec(readFileSync(new URL(name, dir), "utf8"));
  await exec(
    "CREATE TABLE _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  for (const name of baseline) await exec(`INSERT INTO _migrations (name) VALUES ('${name}')`);
  await exec(`
    INSERT INTO orders (id,public_code,full_name,mobile,province,city,address_line,subtotal_irr,total_irr)
      VALUES ('inv-order','INV-ORDER','PRIVATE_SYNTHETIC_ROW_DO_NOT_LOG','09120000000','Synthetic','Synthetic','Synthetic',0,0);
    INSERT INTO order_items (id,order_id,product_name,variant_label,sku,quantity,unit_price_irr,line_total_irr)
      VALUES ('inv-line','inv-order','Synthetic','Synthetic','INV-LINE',1,0,0);
    INSERT INTO payments (id,order_id,provider,status,amount_irr,idempotency_key)
      VALUES ('inv-payment','inv-order','ledger','refund_recorded',0,'inv-payment');
    INSERT INTO payment_attempts (id,order_id,provider,amount_irr,provider_amount_toman,idempotency_key,state)
      VALUES ('inv-attempt','inv-order','mock',0,0,'inv-attempt','settled');
  `);
  const apply = async () => {
    await exec("BEGIN");
    try {
      await exec(sql);
      await exec(`INSERT INTO _migrations (name) VALUES ('${migration}')`);
      await exec("COMMIT");
    } catch (error) {
      await exec("ROLLBACK");
      throw error;
    }
  };
  const installed = async () =>
    (
      await query(
        `SELECT conname, convalidated FROM pg_constraint WHERE conname IN (${qualified}) ORDER BY conname`,
      )
    ).rows;
  return { exec, query, apply, installed, baseline, peer };
}

const isCheck = (error: unknown) => (error as { code?: string }).code === "23514";

test("0021 validates scalar bounds on direct INSERT/UPDATE and preserves valid zero, NULL and refund values", async (t) => {
  const db = await fixture(t);
  await db.apply();
  assert.deepEqual(
    await db.installed(),
    [...checks].sort().map((conname) => ({ conname, convalidated: true })),
  );
  const old = await db.query(
    "SELECT conname FROM pg_constraint WHERE conname IN ('inventory_on_hand_nonnegative','inventory_reserved_nonnegative','cart_items_quantity_positive','product_variants_price_positive')",
  );
  assert.equal(old.rows.length, 4);
  const insertColumns: Record<string, string[]> = {
    orders: [
      "id",
      "public_code",
      "full_name",
      "mobile",
      "province",
      "city",
      "address_line",
      "subtotal_irr",
      "discount_irr",
      "shipping_irr",
      "total_irr",
    ],
    order_items: [
      "id",
      "order_id",
      "product_name",
      "variant_label",
      "sku",
      "quantity",
      "unit_price_irr",
      "line_total_irr",
    ],
    payments: ["id", "order_id", "provider", "status", "amount_irr", "idempotency_key"],
    payment_attempts: [
      "id",
      "order_id",
      "provider",
      "amount_irr",
      "provider_amount_toman",
      "idempotency_key",
      "state",
      "verified_amount_irr",
    ],
  };
  for (const [table, column, value] of [
    ["orders", "subtotal_irr", -1],
    ["orders", "discount_irr", -1],
    ["orders", "shipping_irr", -1],
    ["orders", "total_irr", -1],
    ["order_items", "quantity", 0],
    ["order_items", "quantity", -1],
    ["order_items", "unit_price_irr", -1],
    ["order_items", "line_total_irr", -1],
    ["payments", "amount_irr", -1],
    ["payment_attempts", "amount_irr", -1],
    ["payment_attempts", "provider_amount_toman", -1],
    ["payment_attempts", "verified_amount_irr", -1],
  ] as const) {
    await assert.rejects(
      () => db.exec(`UPDATE ${table} SET ${column} = ${value}`),
      isCheck,
      `${table}.${column} UPDATE`,
    );
    const columns = insertColumns[table];
    const values = columns.map((field) =>
      field === column
        ? String(value)
        : ["id", "public_code", "idempotency_key"].includes(field)
          ? "'bad'"
          : field,
    );
    await assert.rejects(
      () =>
        db.exec(
          `INSERT INTO ${table} (${columns.join(",")}) SELECT ${values.join(",")} FROM ${table}`,
        ),
      isCheck,
      `${table}.${column} INSERT`,
    );
  }
  await db.exec(
    "UPDATE payment_attempts SET verified_amount_irr = 0; UPDATE payment_attempts SET verified_amount_irr = NULL; UPDATE payments SET amount_irr = 500",
  );
  assert.equal(
    (await db.query("SELECT amount_irr::text AS amount FROM payments")).rows[0].amount,
    "500",
  );
  assert.equal(
    (await db.query("SELECT count(*)::int AS count FROM _migrations")).rows[0].count,
    db.baseline.length + 1,
  );
});

for (const [table, column, value] of [
  ["orders", "total_irr", -1],
  ["order_items", "quantity", 0],
  ["payments", "amount_irr", -1],
  ["payment_attempts", "verified_amount_irr", -1],
] as const) {
  test(`0021 rejects incompatible legacy ${table} atomically without exposing or repairing rows`, async (t) => {
    const db = await fixture(t);
    await db.exec(`UPDATE ${table} SET ${column} = ${value}`);
    await assert.rejects(
      () => db.apply(),
      (error: unknown) => {
        const safe = error as { code?: string; message?: string; detail?: string };
        assert.equal(safe.code, "23514");
        assert.match(safe.message ?? "", /^0021 preflight blocked:/);
        assert.doesNotMatch(
          `${safe.message ?? ""} ${safe.detail ?? ""}`,
          /PRIVATE_SYNTHETIC_ROW_DO_NOT_LOG|09120000000/,
        );
        return true;
      },
    );
    assert.deepEqual(await db.installed(), []);
    assert.equal(
      (await db.query(`SELECT (${column})::text AS value FROM ${table}`)).rows[0].value,
      String(value),
    );
    assert.equal(
      (await db.query(`SELECT count(*)::int AS count FROM _migrations WHERE name='${migration}'`))
        .rows[0].count,
      0,
    );
    assert.equal((await db.query("SELECT count(*)::int AS count FROM orders")).rows[0].count, 1);
  });
}

test("0021 disposable schema rollback/reapply preserves rows and remains ordered after 0020", async (t) => {
  const db = await fixture(t);
  assert.equal(db.baseline.at(-1), "0020_oil_product_links.sql");
  await db.apply();
  await db.exec(`BEGIN;
    ALTER TABLE orders DROP CONSTRAINT orders_money_nonnegative;
    ALTER TABLE order_items DROP CONSTRAINT order_items_quantity_positive, DROP CONSTRAINT order_items_money_nonnegative;
    ALTER TABLE payments DROP CONSTRAINT payments_amount_nonnegative;
    ALTER TABLE payment_attempts DROP CONSTRAINT payment_attempts_money_nonnegative;
    DELETE FROM _migrations WHERE name='${migration}'; COMMIT;`);
  assert.deepEqual(await db.installed(), []);
  await db.apply();
  assert.equal((await db.installed()).length, checks.length);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM order_items")).rows[0].count, 1);
});

test("real-PostgreSQL invariant mode refuses Production, remote targets and URL overrides", () => {
  for (const [url, mode] of [
    ["postgres://synthetic@127.0.0.1/shahoo_test", "production"],
    ["postgres://synthetic@example.invalid/shahoo_test", "test"],
    ["postgres://synthetic@127.0.0.1/production", "test"],
    ["postgres://synthetic@127.0.0.1/shahoo_test?host=example.invalid", "test"],
  ])
    assert.throws(() => target(url, mode), /invariant tests require/);
});

test("0021 refuses a contended maintenance lock without recording a migration; succeeds after the reader ends", async (t) => {
  if (!process.env.SHAHOO_INVARIANT_TEST_POSTGRES_URL) {
    t.skip("requires independent real PostgreSQL connections; PGlite cannot prove lock contention");
    return;
  }
  const db = await fixture(t);
  assert.ok(db.peer);
  const reader = await db.peer();
  await reader.query("BEGIN; LOCK TABLE orders IN ACCESS SHARE MODE");
  try {
    await assert.rejects(
      () => db.apply(),
      (error: unknown) => (error as { code?: string }).code === "55P03",
    );
    assert.deepEqual(await db.installed(), []);
    assert.equal(
      (await db.query(`SELECT count(*)::int AS count FROM _migrations WHERE name='${migration}'`))
        .rows[0].count,
      0,
    );
  } finally {
    await reader.query("ROLLBACK");
  }
  await db.apply();
  assert.equal((await db.installed()).length, checks.length);
});
