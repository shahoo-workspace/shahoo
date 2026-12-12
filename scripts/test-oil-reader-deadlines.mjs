#!/usr/bin/env node
// Only synthetic, uniquely named databases/roles on the disposable loopback
// shahoo_test server. Never runs against the encyclopedia's configured live URL.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { readOilTransaction } from "../src/server/oil-encyclopedia/read-only.ts";
import {
  getApprovedOilKnowledge,
  getOilEncyclopediaPool,
} from "../src/server/oil-encyclopedia/client.ts";
import { readOilGuideLanding } from "../src/server/oil-encyclopedia/guide.ts";
import { readOilGuideQuestionnaire } from "../src/server/oil-encyclopedia/recommendations.ts";

let target;
try {
  target = new URL(process.env.DATABASE_URL || "");
} catch {
  /* checked below */
}
if (
  process.env.NODE_ENV !== "test" ||
  !target ||
  !["postgres:", "postgresql:"].includes(target.protocol) ||
  target.hostname !== "127.0.0.1" ||
  target.pathname !== "/shahoo_test" ||
  target.search
) {
  console.error(
    "[oil-deadlines] Refusing: requires NODE_ENV=test and disposable loopback shahoo_test URL without options",
  );
  process.exit(1);
}
const suffix = randomBytes(6).toString("hex");
const dbName = `shahoo_oil_deadline_${suffix}`;
const roleName = `shahoo_oil_reader_${suffix}`;
const password = randomBytes(24).toString("hex");
const adminUrl = new URL(target);
adminUrl.pathname = "/postgres";
const admin = new pg.Pool({
  connectionString: adminUrl.href,
  max: 1,
  connectionTimeoutMillis: 5_000,
  query_timeout: 8_000,
});
let setup, sourcePool;
let databaseCreated = false,
  roleCreated = false;
let phase = "create isolated fixtures";
const previous = {
  enabled: process.env.OIL_ENCYCLOPEDIA_ENABLED,
  url: process.env.OIL_ENCYCLOPEDIA_DATABASE_URL,
};
try {
  await admin.query(`CREATE DATABASE "${dbName}"`);
  databaseCreated = true;
  // Generated hex literals only; no identifier/value is accepted from argv.
  // Do not put this SQL, URLs or environment values into evidence output.
  await admin.query("SET log_min_error_statement = 'panic'");
  await admin.query(
    `CREATE ROLE "${roleName}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
  );
  roleCreated = true;
  const setupUrl = new URL(target);
  setupUrl.pathname = "/" + dbName;
  setup = new pg.Pool({
    connectionString: setupUrl.href,
    max: 1,
    connectionTimeoutMillis: 5_000,
    query_timeout: 8_000,
  });
  const version = (await setup.query("SHOW server_version")).rows[0].server_version;
  console.log(`[oil-deadlines] disposable PostgreSQL ${version}`);
  await setup.query(`
    CREATE SCHEMA oil_encyclopedia;
    CREATE TABLE oil_encyclopedia.fixture_delay (seconds double precision NOT NULL);
    INSERT INTO oil_encyclopedia.fixture_delay VALUES (8);
    CREATE VIEW oil_encyclopedia.public_guide_areas AS
      SELECT 'fixture-area'::text AS id, 'fixture'::text AS slug,
        'Synthetic fixture'::text AS name_en, 'داده آزمایشی'::text AS name_fa,
        ''::text AS description, ''::text AS seo_title, ''::text AS seo_description,
        1::integer AS sort_order, 0::integer AS available_oil_count
      FROM oil_encyclopedia.fixture_delay d CROSS JOIN LATERAL pg_sleep(d.seconds);
    CREATE VIEW oil_encyclopedia.public_oil_profiles AS
      SELECT 'OIL-TEST'::text AS oil_id, 'داده آزمایشی'::text AS name_fa,
        NULL::text AS oil_kind, NULL::text AS texture,
        NULL::text AS use_face, NULL::text AS use_body, NULL::text AS use_massage,
        NULL::text AS use_hair_shaft, NULL::text AS use_scalp,
        'eligible'::text AS safety_customer_status
      FROM oil_encyclopedia.fixture_delay d CROSS JOIN LATERAL pg_sleep(d.seconds);
    CREATE VIEW oil_encyclopedia.public_safety_warnings AS
      SELECT NULL::text AS oil_id, NULL::text AS customer_text WHERE false;
    GRANT USAGE ON SCHEMA oil_encyclopedia TO "${roleName}";
    GRANT SELECT ON oil_encyclopedia.public_guide_areas,
      oil_encyclopedia.public_oil_profiles, oil_encyclopedia.public_safety_warnings TO "${roleName}";
  `);
  const readerUrl = new URL(setupUrl);
  readerUrl.username = roleName;
  readerUrl.password = password;
  // Deliberately weak startup option: SET LOCAL must still enforce the limit.
  readerUrl.searchParams.set("statement_timeout", "0");
  process.env.OIL_ENCYCLOPEDIA_ENABLED = "true";
  process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = readerUrl.href;
  sourcePool = await getOilEncyclopediaPool();
  assert.equal(sourcePool.options.max, 2);

  phase = "server cancellation and least privilege";
  let slowPid, code;
  const start = Date.now();
  await assert.rejects(
    readOilTransaction(sourcePool, async (client) => {
      const state = (
        await client.query(`SELECT pg_backend_pid() AS pid,
      current_setting('transaction_read_only') AS read_only,
      current_setting('statement_timeout') AS deadline,
      (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser`)
      ).rows[0];
      slowPid = state.pid;
      assert.equal(state.read_only, "on");
      assert.equal(state.deadline, "5s");
      assert.equal(state.superuser, false);
      try {
        await client.query("SELECT pg_sleep(8)");
      } catch (error) {
        code = error.code;
        throw error;
      }
    }),
    { message: "The configured oil knowledge source is unavailable." },
  );
  assert.equal(code, "57014", "PostgreSQL must cancel SQL, not merely abandon the JS wait");
  assert.ok(Date.now() - start < 7_500, "slow statement must be bounded");
  const nextPid = await readOilTransaction(
    sourcePool,
    async (client) => (await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid,
  );
  assert.notEqual(nextPid, slowPid, "failed connection must not be recycled");
  assert.equal(
    (await setup.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid = $1", [slowPid]))
      .rows[0].n,
    0,
  );

  phase = "bounded pool acquisition";
  const held = await Promise.all([sourcePool.connect(), sourcePool.connect()]);
  try {
    const waitStart = Date.now();
    await assert.rejects(getApprovedOilKnowledge(["OIL-TEST"]), /source is unavailable/);
    assert.ok(Date.now() - waitStart < 7_500, "pool queue must be bounded");
    assert.equal(sourcePool.waitingCount, 0);
  } finally {
    for (const client of held) client.release();
  }

  phase = "whole-transaction deadline across individually fast statements";
  const batchStart = Date.now();
  let completed = 0;
  await assert.rejects(
    readOilTransaction(sourcePool, async (client) => {
      for (let i = 0; i < 4; i++) {
        await client.query("SELECT pg_sleep(3)");
        completed++;
      }
      return "must not expose a partial or late result";
    }),
    /source is unavailable/,
  );
  assert.ok(Date.now() - batchStart < 12_000, "whole read transaction must be bounded");
  assert.ok(completed < 4);
  await readOilTransaction(sourcePool, (client) => client.query("SELECT 1"));

  phase = "all reader families fail closed on slow views";
  await assert.rejects(getApprovedOilKnowledge(["OIL-TEST"]), {
    message: "The configured oil knowledge source is unavailable.",
  });
  assert.deepEqual(await readOilGuideLanding(), { status: "unavailable", data: [] });
  const questionnaire = await readOilGuideQuestionnaire();
  assert.equal(questionnaire.status, "unavailable");
  assert.deepEqual(questionnaire.data.areas, []);

  phase = "pool recovery and successful approved-view reads";
  await setup.query("UPDATE oil_encyclopedia.fixture_delay SET seconds = 0");
  const landing = await readOilGuideLanding();
  assert.equal(landing.status, "ready");
  assert.equal(landing.data[0].id, "fixture-area");
  assert.equal((await getApprovedOilKnowledge(["OIL-TEST"])).size, 1);
  await assert.rejects(
    readOilTransaction(sourcePool, (client) =>
      client.query("DELETE FROM oil_encyclopedia.fixture_delay"),
    ),
    /source is unavailable/,
  );
  assert.equal(
    (await setup.query("SELECT count(*)::int AS n FROM oil_encyclopedia.fixture_delay")).rows[0].n,
    1,
  );
  await readOilTransaction(sourcePool, (client) => client.query("SELECT 1"));
  assert.ok(sourcePool.totalCount <= 2);
  console.log(
    "[oil-deadlines] PASS: real PG cancellation, bounded pool/transaction waits, read-only/non-superuser, no stale backend reuse, all readers fail closed, successful replacement reads",
  );
} catch (error) {
  console.error(
    `[oil-deadlines] FAIL at ${phase}; ${/^[A-Z0-9_]+$/.test(error?.code || "") ? error.code : "details suppressed"}`,
  );
  process.exitCode = 1;
} finally {
  if (sourcePool) await sourcePool.end();
  if (setup) await setup.end();
  if (previous.enabled === undefined) delete process.env.OIL_ENCYCLOPEDIA_ENABLED;
  else process.env.OIL_ENCYCLOPEDIA_ENABLED = previous.enabled;
  if (previous.url === undefined) delete process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
  else process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = previous.url;
  try {
    if (databaseCreated) await admin.query(`DROP DATABASE "${dbName}" WITH (FORCE)`);
    if (roleCreated) await admin.query(`DROP ROLE "${roleName}"`);
    console.log("[oil-deadlines] Cleanup: only harness-owned scratch database and role removed");
  } catch {
    console.error(
      "[oil-deadlines] Cleanup failed for harness-owned resources; inspect disposable server",
    );
    process.exitCode = 1;
  } finally {
    await admin.end();
  }
}
