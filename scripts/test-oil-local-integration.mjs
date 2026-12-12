#!/usr/bin/env node
// Synthetic import -> PostgreSQL views -> restricted reader -> recommendation
// -> real storefront lookup. This is not approval of any real encyclopedia data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { importOilEncyclopediaTables } from "./import-oil-encyclopedia.mjs";

let target;
try {
  target = new URL(process.env.DATABASE_URL || "");
} catch {
  /* guard below */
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
    "[oil-integration] Refusing: NODE_ENV=test and option-free loopback shahoo_test required",
  );
  process.exit(1);
}
const suffix = randomBytes(6).toString("hex");
const database = `shahoo_oil_integration_${suffix}`;
const login = `oil_reader_${suffix}`;
const password = randomBytes(24).toString("hex");
const group = "shahoo_oil_encyclopedia_reader";
const adminUrl = new URL(target);
adminUrl.pathname = "/postgres";
function safePool(options) {
  const pool = new pg.Pool(options);
  pool.on("error", () => {
    console.error("[oil-integration] Harness database connection failed");
    process.exitCode = 1;
  });
  return pool;
}
const admin = safePool({
  connectionString: adminUrl.href,
  max: 1,
  connectionTimeoutMillis: 5000,
});
let setup, reader, appPool, sourcePool, directory;
let createdDatabase = false,
  createdLogin = false,
  createdGroup = false;
let phase = "preflight";
const originalEnv = { ...process.env };
const answers = {
  areaSlugs: ["hair"],
  categoryIds: ["cat-hair-shaft"],
  concernIds: ["concern-hs-01"],
  texture: "",
};
try {
  assert.equal(
    (await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [group])).rowCount,
    0,
    "Use a fresh disposable server; do not modify an existing importer role",
  );
  await admin.query(`CREATE DATABASE "${database}"`);
  createdDatabase = true;
  const url = new URL(target);
  url.pathname = "/" + database;
  setup = safePool({ connectionString: url.href, max: 1, connectionTimeoutMillis: 5000 });
  console.log(
    "[oil-integration] disposable PostgreSQL " +
      (await setup.query("SHOW server_version")).rows[0].server_version,
  );
  phase = "synthetic JSON import and hidden defaults";
  directory = await mkdtemp(join(tmpdir(), "shahoo-oil-integration-"));
  const ddl = `
    CREATE TABLE oils (oil_id text PRIMARY KEY, name_fa text, name_en text, scientific_name text,
      inci_name text, other_names text[], oil_kind text, texture text, source_ids text[]);
    CREATE TABLE applications (app_id text PRIMARY KEY, category text, name_fa text);
    CREATE TABLE problems (problem_id text PRIMARY KEY, name_fa text);
    CREATE TABLE sources (source_id text PRIMARY KEY);
    CREATE TABLE record_sources (table_name text, record_id text, source_id text REFERENCES sources(source_id),
      role text, PRIMARY KEY(table_name,record_id,source_id));
    CREATE TABLE problem_oil_map (map_id text PRIMARY KEY, oil_id text REFERENCES oils(oil_id),
      app_id text REFERENCES applications(app_id), problem_id text REFERENCES problems(problem_id),
      evidence_level text, claim_status text, rank integer, show_usage_method boolean,
      approved boolean NOT NULL DEFAULT false);
    CREATE TABLE warning_fixture (id text PRIMARY KEY, oil_id text, customer_text text);
    CREATE VIEW public_oil_profiles AS SELECT * FROM oils WHERE false;
    CREATE VIEW public_problem_oils AS SELECT * FROM problem_oil_map WHERE approved IS TRUE;
    CREATE VIEW public_safety_warnings AS SELECT oil_id,customer_text FROM warning_fixture;
    CREATE ROLE shahoo_web_reader NOLOGIN;
    GRANT USAGE ON SCHEMA public TO shahoo_web_reader;
    GRANT SELECT ON public_oil_profiles, public_problem_oils, public_safety_warnings TO shahoo_web_reader;
  `;
  const data = {
    oils: Array.from({ length: 41 }, (_, i) => ({
      oil_id: `fixture-${String(i + 1).padStart(2, "0")}`,
      name_fa: "نام خام منتشرنشده",
      source_ids: ["synthetic-source"],
    })),
    applications: [{ app_id: "HS-01", category: "ساقه مو", name_fa: "موضوع مصنوعی" }],
    problems: [{ problem_id: "problem", name_fa: "موضوع مصنوعی" }],
    sources: [{ source_id: "synthetic-source" }],
    record_sources: [],
    warning_fixture: [],
    problem_oil_map: Array.from({ length: 5 }, (_, i) => ({
      map_id: `map-${i + 1}`,
      oil_id: `fixture-0${i + 1}`,
      app_id: "HS-01",
      problem_id: "problem",
      rank: i,
      evidence_level: "synthetic",
      approved: false,
    })),
  };
  for (const [table, rows] of Object.entries(data))
    await writeFile(join(directory, table + ".json"), JSON.stringify(rows), { mode: 0o600 });
  const client = await setup.connect();
  try {
    await client.query("BEGIN");
    await assert.rejects(
      importOilEncyclopediaTables(client, {
        ddl,
        dataDir: directory,
        files: ["oils.json", "oils.json"],
      }),
      /Duplicate active JSON files/,
    );
    await client.query("ROLLBACK");
    assert.equal(
      (await client.query("SELECT to_regnamespace('oil_encyclopedia') AS schema")).rows[0].schema,
      null,
    );
    assert.equal(
      (await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [group])).rowCount,
      0,
    );
    await client.query("BEGIN");
    const summary = await importOilEncyclopediaTables(client, {
      ddl,
      dataDir: directory,
      files: Object.keys(data)
        .map((name) => name + ".json")
        .reverse(),
    });
    createdGroup = true;
    assert.equal(summary.recordSourceLinks, 41);
    assert.equal(summary.guideTaxonomy.pendingRecommendationReviews, 41);
    assert.equal(summary.guideTaxonomy.hiddenMappings, 5);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    createdGroup = false;
    throw error;
  } finally {
    client.release();
  }
  await admin.query("SET log_min_error_statement='panic'");
  await admin.query(
    `CREATE ROLE "${login}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT`,
  );
  createdLogin = true;
  await admin.query(`GRANT ${group} TO "${login}"`);
  const readerUrl = new URL(url);
  readerUrl.username = login;
  readerUrl.password = password;
  reader = safePool({ connectionString: readerUrl.href, max: 1, connectionTimeoutMillis: 5000 });
  process.env.OIL_ENCYCLOPEDIA_ENABLED = "true";
  process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = readerUrl.href;
  process.env.DATABASE_URL = url.href;
  delete process.env.MIGRATION_DB_ROLE;
  const { readOilGuideQuestionnaire, recommendOilGuide } =
    await import("../src/server/oil-encyclopedia/recommendations.ts");
  const { getOilEncyclopediaPool } = await import("../src/server/oil-encyclopedia/client.ts");
  sourcePool = await getOilEncyclopediaPool();
  const questionnaire = await readOilGuideQuestionnaire();
  assert.equal(questionnaire.status, "ready");
  assert.equal(questionnaire.data.totalCanonicalOils, 41);
  assert.equal(questionnaire.data.eligibleOilCount, 0);
  assert.equal(questionnaire.data.concerns.length, 0);
  assert.equal((await recommendOilGuide(answers)).state, "invalid_answers");

  phase = "explicit synthetic approvals, provenance and safety gates";
  await setup.query(`UPDATE oil_encyclopedia.guide_concerns SET review_status='approved',
    display_status='published', reviewed_by='synthetic-reviewer', reviewed_at=now();
    UPDATE oil_encyclopedia.oil_guide_mappings SET review_status='approved',display_status='published',
      reviewed_by='synthetic-reviewer',reviewed_at=now();`);
  assert.equal((await recommendOilGuide(answers)).state, "insufficient_approved_data");
  await assert.rejects(
    setup.query(`UPDATE oil_encyclopedia.guide_recommendation_reviews
    SET review_status='approved',recommendation_status='eligible',safety_decision='eligible',
      display_status='published',name_fa='نمونه',reviewed_by='synthetic-reviewer',reviewed_at=now()
    WHERE oil_id='fixture-01'`),
    { code: "23514" },
  );
  await setup.query(`UPDATE oil_encyclopedia.guide_recommendation_reviews SET review_status='approved',
    recommendation_status='eligible',safety_decision='eligible',display_status='published',
    name_fa='نمونه آزمایشی',reviewed_by='synthetic-reviewer',reviewed_at=now(),
    source_version='synthetic',source_record_ref=oil_id,review_note='Synthetic fixture, not real approval'
    WHERE oil_id IN ('fixture-01','fixture-02','fixture-03','fixture-04','fixture-05');
    UPDATE oil_encyclopedia.guide_recommendation_reviews SET safety_decision='eligible_with_caution'
      WHERE oil_id='fixture-04';`);
  // Snapshots alone cannot bypass the upstream approved relationship view.
  assert.equal((await readOilGuideQuestionnaire()).data.eligibleOilCount, 0);
  await setup.query(
    `UPDATE oil_encyclopedia.problem_oil_map SET approved=true WHERE map_id <> 'map-5'`,
  );
  assert.equal((await readOilGuideQuestionnaire()).data.eligibleOilCount, 3);
  await setup.query(`INSERT INTO oil_encyclopedia.warning_fixture VALUES
    ('warning','fixture-04','هشدار مصنوعی، فاقد دستور مصرف');
    UPDATE oil_encyclopedia.guide_recommendation_reviews SET recommendation_status='excluded',display_status='hidden'
      WHERE oil_id='fixture-01'`);
  const caution = await recommendOilGuide(answers);
  assert.equal(caution.state, "results");
  assert.deepEqual(caution.recommendations.find((x) => x.oilId === "fixture-04")?.safetyWarnings, [
    "هشدار مصنوعی، فاقد دستور مصرف",
  ]);
  await setup.query(`DELETE FROM oil_encyclopedia.warning_fixture;
    UPDATE oil_encyclopedia.guide_recommendation_reviews SET recommendation_status='eligible',display_status='published'
      WHERE oil_id='fixture-01'`);

  phase = "real storefront schema and optional commerce mapping";
  const migration = spawnSync(process.execPath, ["scripts/migrate.mjs"], {
    env: process.env,
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(migration.status, 0, "Disposable storefront migration failed; output suppressed");
  const ranked = await recommendOilGuide(answers);
  assert.equal(ranked.state, "results");
  assert.equal(ranked.totalCanonicalOils, 41);
  assert.deepEqual(
    ranked.recommendations.map((x) => x.oilId),
    ["fixture-01", "fixture-02", "fixture-03"],
  );
  assert.ok(ranked.recommendations.every((x) => x.commerce.availability === "not_mapped"));
  const signature = (x) => x.recommendations.map(({ oilId, score }) => ({ oilId, score }));
  await setup.query(`INSERT INTO product_categories(id,slug,name,short_name) VALUES ('fixture','fixture','نمونه','نمونه');
    INSERT INTO products(id,category_id,slug,sku,name,status) VALUES ('fixture','fixture','fixture','fixture','نمونه','published');
    INSERT INTO product_variants(id,product_id,sku,label,price_irr,is_default) VALUES ('fixture','fixture','fixture','نمونه',10000,true);
    INSERT INTO inventory(variant_id,on_hand) VALUES ('fixture',3);
    INSERT INTO oil_product_links(product_id,oil_id) VALUES ('fixture','fixture-01');`);
  assert.equal(
    (await recommendOilGuide(answers)).recommendations[0].commerce.availability,
    "not_mapped",
  );
  // Mapping provenance is a synthetic identity, never an actual administrator credential.
  await setup.query(
    "INSERT INTO admin_users(id,full_name) VALUES ('fixture-reviewer','Synthetic reviewer')",
  );
  const adminId = "fixture-reviewer";
  await setup.query(
    `UPDATE oil_product_links SET mapping_status='approved',verified_by=$1,verified_at=now()`,
    [adminId],
  );
  const available = await recommendOilGuide(answers);
  assert.deepEqual(signature(available), signature(ranked));
  assert.deepEqual(available.recommendations[0].commerce, {
    availability: "available",
    productHref: "/product/fixture",
  });
  await setup.query("UPDATE inventory SET reserved=3");
  const out = await recommendOilGuide(answers);
  assert.deepEqual(signature(out), signature(ranked));
  assert.equal(out.recommendations[0].commerce.availability, "out_of_stock");
  await setup.query("UPDATE products SET status='draft'");
  const draft = await recommendOilGuide(answers);
  assert.deepEqual(signature(draft), signature(ranked));
  assert.deepEqual(draft.recommendations[0].commerce, {
    availability: "unavailable",
    productHref: null,
  });
  await setup.query("ALTER TABLE oil_product_links RENAME TO fixture_unavailable_links");
  const noCommerce = await recommendOilGuide(answers);
  assert.deepEqual(signature(noCommerce), signature(ranked));
  assert.ok(noCommerce.recommendations.every((x) => x.commerce.availability === "unavailable"));
  await setup.query("ALTER TABLE fixture_unavailable_links RENAME TO oil_product_links");

  phase = "least privilege and withdrawal fail closed";
  for (const sql of [
    "SELECT * FROM oil_encyclopedia.oils",
    "SELECT * FROM public.products",
    "UPDATE oil_encyclopedia.guide_recommendation_reviews SET display_status='published'",
    "CREATE TABLE oil_encyclopedia.forbidden(id integer)",
  ])
    await assert.rejects(reader.query(sql), { code: "42501" });
  assert.equal(
    (
      await reader.query(
        "SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user",
      )
    ).rows[0].rolsuper,
    false,
  );
  await setup.query(
    "UPDATE oil_encyclopedia.problem_oil_map SET approved=false WHERE map_id='map-3'",
  );
  const withdrawn = await recommendOilGuide(answers);
  assert.equal(withdrawn.state, "insufficient_approved_data");
  assert.deepEqual(withdrawn.recommendations, []);
  await setup.query("UPDATE oil_encyclopedia.guide_concerns SET is_active=false");
  assert.equal((await recommendOilGuide(answers)).state, "invalid_answers");
  process.env.OIL_ENCYCLOPEDIA_ENABLED = "false";
  assert.equal((await recommendOilGuide(answers)).status, "disabled");
  const { getPgPool } = await import("../src/lib/db.ts");
  appPool = await getPgPool();
  console.log(
    "[oil-integration] PASS: synthetic JSON import, 41 hidden defaults, provenance/source/safety gates, three ranked oils, explicit commerce mapping and inventory-independent scores, view-only role, withdrawal",
  );
} catch (error) {
  console.error(
    `[oil-integration] FAIL at ${phase}; ${/^[A-Z0-9_]+$/.test(error?.code || "") ? error.code : "details suppressed"}`,
  );
  process.exitCode = 1;
} finally {
  // DB singleton may have been opened before an assertion failed.
  if (globalThis.__pgPoolPromise__) await (await globalThis.__pgPoolPromise__).end();
  else if (appPool) await appPool.end();
  if (sourcePool) await sourcePool.end();
  if (reader) await reader.end();
  if (setup) await setup.end();
  for (const key of [
    "DATABASE_URL",
    "OIL_ENCYCLOPEDIA_ENABLED",
    "OIL_ENCYCLOPEDIA_DATABASE_URL",
    "MIGRATION_DB_ROLE",
  ])
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  try {
    if (createdDatabase) await admin.query(`DROP DATABASE "${database}"`);
    if (createdLogin) await admin.query(`DROP ROLE "${login}"`);
    if (createdGroup) await admin.query(`DROP ROLE ${group}`);
    if (directory) await rm(directory, { recursive: true, force: true });
    console.log(
      "[oil-integration] Cleanup: only harness-owned database, roles and synthetic JSON removed",
    );
  } catch {
    console.error("[oil-integration] Cleanup failed; inspect disposable server");
    process.exitCode = 1;
  } finally {
    await admin.end();
  }
}
