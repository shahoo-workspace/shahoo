import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const smokeScript = fileURLToPath(new URL("./test-postgres-smoke.mjs", import.meta.url));
const rejectedTargets = [
  ["remote host", "postgresql://fixture:fixture@db.example:5432/shahoo_test"],
  ["unexpected local port", "postgresql://fixture:fixture@127.0.0.1:5433/shahoo_test"],
  ["different database", "postgresql://fixture:fixture@127.0.0.1:5432/production"],
  ["query options", "postgresql://fixture:fixture@127.0.0.1:5432/shahoo_test?sslmode=require"],
];

for (const [label, databaseUrl] of rejectedTargets) {
  test(`PostgreSQL smoke guard rejects ${label} before connecting`, () => {
    const result = spawnSync(process.execPath, [smokeScript], {
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Only the disposable loopback shahoo_test database is accepted/);
  });
}
