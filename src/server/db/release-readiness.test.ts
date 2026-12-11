import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../../lib/db.ts";
import { assertReleaseReady, releaseMigrationNames } from "./release-readiness.ts";

test("release readiness rejects empty, older, newer and forged ledgers without writing data", async () => {
  const expected = await releaseMigrationNames();
  const files = (await readdir(new URL("../../../migrations/", import.meta.url)))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  assert.deepEqual(expected, files);
  const pg = new PGlite();
  const sql: Pick<Sql, "query"> = {
    query: async <T>(text: string, params?: unknown[]) => (await pg.query<T>(text, params)).rows,
  };
  try {
    await assert.rejects(assertReleaseReady(sql, expected));
    await pg.exec(`CREATE TABLE _migrations(name text PRIMARY KEY);
      CREATE TABLE coupons(per_customer_limit integer);
      CREATE TABLE sms_outbox(lease_token text);
      CREATE TABLE notification_deliveries(lease_token text);`);
    await assert.rejects(assertReleaseReady(sql, expected), /release_schema_incompatible/);
    for (const name of expected.slice(0, -1))
      await pg.query("INSERT INTO _migrations VALUES ($1)", [name]);
    await assert.rejects(assertReleaseReady(sql, expected), /release_schema_incompatible/);
    await pg.query("INSERT INTO _migrations VALUES ($1)", [expected.at(-1)]);
    await assertReleaseReady(sql, expected);
    await pg.query("INSERT INTO _migrations VALUES ($1)", ["9999_unreviewed.sql"]);
    await assert.rejects(assertReleaseReady(sql, expected), /release_schema_incompatible/);
    await pg.query("DELETE FROM _migrations WHERE name=$1", ["9999_unreviewed.sql"]);
    await pg.query("UPDATE _migrations SET name=$1 WHERE name=$2", [
      "9999_unreviewed.sql",
      expected.at(-1),
    ]);
    await assert.rejects(assertReleaseReady(sql, expected), /release_schema_incompatible/);
    await pg.query("UPDATE _migrations SET name=$1 WHERE name=$2", [
      expected.at(-1),
      "9999_unreviewed.sql",
    ]);
    await pg.exec("ALTER TABLE coupons DROP COLUMN per_customer_limit");
    await assert.rejects(assertReleaseReady(sql, expected), /per_customer_limit/);
    await pg.exec("ALTER TABLE coupons ADD COLUMN per_customer_limit integer");
    await pg.exec("BEGIN READ ONLY");
    await assertReleaseReady(sql, expected);
    await pg.exec("COMMIT");
    assert.deepEqual(
      (await pg.query<{ name: string }>("SELECT name FROM _migrations ORDER BY name")).rows.map(
        (row) => row.name,
      ),
      expected,
    );
    await assert.rejects(assertReleaseReady(sql, []), /release_inventory_invalid/);
    await assert.rejects(
      assertReleaseReady(sql, [expected[0], expected[0]]),
      /release_inventory_invalid/,
    );
  } finally {
    await pg.close();
  }
});
