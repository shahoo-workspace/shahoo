import assert from "node:assert/strict";
import test from "node:test";
import {
  getApprovedOilKnowledge,
  getOilEncyclopediaPool,
  isOilEncyclopediaEnabled,
} from "./client.ts";

test("oil encyclopedia remains disabled unless explicitly enabled", () => {
  assert.equal(isOilEncyclopediaEnabled({}), false);
  assert.equal(isOilEncyclopediaEnabled({ OIL_ENCYCLOPEDIA_ENABLED: "false" }), false);
  assert.equal(isOilEncyclopediaEnabled({ OIL_ENCYCLOPEDIA_ENABLED: "1" }), false);
  assert.equal(isOilEncyclopediaEnabled({ OIL_ENCYCLOPEDIA_ENABLED: "true" }), true);
});

test("enabled reader requires its own URL and never borrows the storefront URL", async () => {
  const oldEnabled = process.env.OIL_ENCYCLOPEDIA_ENABLED;
  const oldReaderUrl = process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
  const oldStorefrontUrl = process.env.DATABASE_URL;
  process.env.OIL_ENCYCLOPEDIA_ENABLED = "true";
  delete process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
  process.env.DATABASE_URL = "postgres://storefront-only.example/db";
  try {
    await assert.rejects(
      getApprovedOilKnowledge(["OIL-001"]),
      /OIL_ENCYCLOPEDIA_DATABASE_URL is missing/,
    );
  } finally {
    if (oldEnabled === undefined) delete process.env.OIL_ENCYCLOPEDIA_ENABLED;
    else process.env.OIL_ENCYCLOPEDIA_ENABLED = oldEnabled;
    if (oldReaderUrl === undefined) delete process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
    else process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = oldReaderUrl;
    if (oldStorefrontUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = oldStorefrontUrl;
  }
});

test("the isolated pool has bounded acquisition, server SQL and client transport waits", async () => {
  const previous = process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
  process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = "postgresql://synthetic.invalid/unused";
  const pool = await getOilEncyclopediaPool(); // Creating a pool does not connect.
  try {
    assert.equal(pool.options.max, 2);
    assert.equal(pool.options.connectionTimeoutMillis, 5_000);
    assert.equal(pool.options.statement_timeout, 5_000);
    assert.equal(pool.options.query_timeout, 6_000);
    assert.equal(pool.options.idle_in_transaction_session_timeout, 6_000);
  } finally {
    await pool.end();
    delete (globalThis as typeof globalThis & { __shahooOilEncyclopediaPool__?: unknown })
      .__shahooOilEncyclopediaPool__;
    if (previous === undefined) delete process.env.OIL_ENCYCLOPEDIA_DATABASE_URL;
    else process.env.OIL_ENCYCLOPEDIA_DATABASE_URL = previous;
  }
});
