import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("Oil integration harness refuses non-test, remote, wrong-database and option-bearing targets", () => {
  for (const [mode, url] of [
    ["production", "postgresql://127.0.0.1/shahoo_test"],
    ["test", "postgresql://example.invalid/shahoo_test"],
    ["test", "postgresql://127.0.0.1/existing_database"],
    ["test", "postgresql://127.0.0.1/shahoo_test?options=unsafe"],
    ["test", "https://127.0.0.1/shahoo_test"],
    ["test", ""],
  ]) {
    const result = spawnSync(process.execPath, ["scripts/test-oil-local-integration.mjs"], {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, NODE_ENV: mode, DATABASE_URL: url },
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(
      result.stderr.trim(),
      "[oil-integration] Refusing: NODE_ENV=test and option-free loopback shahoo_test required",
    );
  }
});
