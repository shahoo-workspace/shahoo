#!/usr/bin/env node
/**
 * Verify node-postgres removes an idle client after a backend disconnect and
 * the same pool can acquire a replacement. This only accepts the disposable
 * loopback shahoo_test database used by CI.
 */
import pg from "pg";
import { attachIdlePgPoolErrorHandler } from "../src/lib/postgres-pool-errors.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (process.env.GITHUB_ACTIONS !== "true") {
  console.error(
    "[postgres-pool-recovery] This destructive connection test is restricted to GitHub Actions",
  );
  process.exit(1);
}
if (!databaseUrl) {
  console.error("[postgres-pool-recovery] DATABASE_URL is required");
  process.exit(1);
}

let target;
try {
  target = new URL(databaseUrl);
} catch {
  console.error("[postgres-pool-recovery] DATABASE_URL must be a PostgreSQL URL");
  process.exit(1);
}
if (
  !["postgres:", "postgresql:"].includes(target.protocol) ||
  !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
  target.port !== "5432" ||
  target.pathname !== "/shahoo_test" ||
  target.search
) {
  console.error(
    "[postgres-pool-recovery] Only the disposable loopback shahoo_test database is accepted",
  );
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: databaseUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
});
const controlPool = new pg.Pool({
  connectionString: databaseUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
});
let errorTimer;
const idleError = new Promise((resolve, reject) => {
  errorTimer = setTimeout(
    () => reject(new Error("Timed out waiting for the idle-client error")),
    10_000,
  );
  attachIdlePgPoolErrorHandler(pool, {
    error(message, metadata) {
      if (message === "[db] idle PostgreSQL client error") resolve(metadata);
    },
  });
});

try {
  const first = await pool.query("SELECT pg_backend_pid() AS pid");
  const firstPid = first.rows[0]?.pid;
  if (!Number.isInteger(firstPid)) throw new Error("PostgreSQL did not return a backend PID");

  const terminated = await controlPool.query("SELECT pg_terminate_backend($1) AS terminated", [
    firstPid,
  ]);
  if (terminated.rows[0]?.terminated !== true)
    throw new Error("Could not terminate the disposable test backend");

  const errorMetadata = await idleError;
  clearTimeout(errorTimer);
  if (!errorMetadata || typeof errorMetadata.name !== "string") {
    throw new Error("Idle client error was not recorded with bounded metadata");
  }

  const replacement = await pool.query("SELECT pg_backend_pid() AS pid, 1 AS recovered");
  if (replacement.rows[0]?.pid === firstPid || replacement.rows[0]?.recovered !== 1) {
    throw new Error("Pool did not recover using a replacement PostgreSQL backend");
  }

  console.log("[postgres-pool-recovery] OK — idle backend error handled and pool reconnected");
} catch (error) {
  clearTimeout(errorTimer);
  console.error("[postgres-pool-recovery] failed:", error?.message || error);
  process.exitCode = 1;
} finally {
  await Promise.all([pool.end(), controlPool.end()]);
}
