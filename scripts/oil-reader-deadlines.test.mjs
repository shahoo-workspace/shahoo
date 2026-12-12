import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

for (const [name, mode, target] of [
  ["production mode", "production", "postgresql://127.0.0.1/shahoo_test"],
  ["external host", "test", "postgresql://synthetic.invalid/shahoo_test"],
  ["wrong database", "test", "postgresql://127.0.0.1/customer_database"],
  ["connection options", "test", "postgresql://127.0.0.1/shahoo_test?options=untrusted"],
]) {
  test(`Oil Guide PG harness refuses ${name} before provisioning`, () => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const result = spawnSync(
      process.execPath,
      [
        "--experimental-transform-types",
        "--import",
        "./scripts/ts-alias-register.mjs",
        "scripts/test-oil-reader-deadlines.mjs",
      ],
      {
        cwd: root,
        env: { NODE_ENV: mode, DATABASE_URL: target },
        encoding: "utf8",
        timeout: 15_000,
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\[oil-deadlines\] Refusing:/);
    assert.equal(result.stdout, "");
    assert.ok(!result.stderr.includes(target), "refusal must not echo the connection URL");
  });
}
