#!/usr/bin/env node
/**
 * READ-ONLY upgrade preflight (T12). Lists pending migrations and runs the
 * count-only data checks the guarded migrations (0021, 0024) would fail on.
 * It never writes: the session is set to read-only and nothing is migrated.
 *
 *   DATABASE_URL=... node scripts/migration-preflight.mjs
 *
 * Exit 0 = go (apply with the normal migrator), 1 = blocked or error.
 * Prints counts only, never row contents.
 */
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { pendingMigrations } from "./migration-plan.mjs";
import { MIGRATION_PREFLIGHT, runPreflight } from "./migration-preflight-checks.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("[preflight] DATABASE_URL is required.");
  process.exit(1);
}
const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 });
try {
  await client.connect();
  await client.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
  await client.query("SET statement_timeout = '60s'");
  const ledger = (await client.query("SELECT to_regclass('public._migrations') IS NOT NULL AS ok"))
    .rows[0]?.ok;
  const applied = ledger
    ? (await client.query("SELECT name FROM _migrations")).rows.map((row) => row.name)
    : [];
  const pending = pendingMigrations(await readdir(migrationsDir), applied).map(
    (entry) => entry.name,
  );
  console.log(
    `[preflight] applied: ${applied.length}; pending: ${pending.length ? pending.join(", ") : "none"}`,
  );
  if (pending.length === 0) {
    console.log("[preflight] up to date — nothing to apply.");
  } else {
    const report = await runPreflight((sql) => client.query(sql), pending);
    for (const row of report.results) {
      console.log(
        `[preflight] ${row.migration}: ${row.label}${row.count === null ? "" : ` = ${row.count}`}`,
      );
    }
    for (const name of pending)
      if (!MIGRATION_PREFLIGHT[name]) console.log(`[preflight] ${name}: no data precondition`);
    if (report.writersStopped)
      console.log(
        "[preflight] NOTE: 0021 needs exclusive locks — stop the app service and worker before migrating.",
      );
    if (!report.ok) {
      console.error(
        `[preflight] BLOCKED: ${report.blocked.length} check(s) found rows. Do not migrate; an owner-approved data fix is needed first.`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        "[preflight] GO: take a verified backup, stop writers, then run the normal migrator.",
      );
    }
  }
} catch (error) {
  console.error(`[preflight] failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
