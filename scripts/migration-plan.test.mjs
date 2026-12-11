import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isMigrationFile, migrationName, pendingMigrations } from "./migration-plan.mjs";
import { projectRoot } from "./with-app-env.mjs";

test("_migrations keys on basename, not path", () => {
  assert.equal(migrationName("/migrations/0002_todos.sql"), "0002_todos.sql");
  assert.equal(migrationName("migrations/sub/0001_a.sql"), "0001_a.sql");
  assert.equal(migrationName("0001_a.sql"), "0001_a.sql");
});

test("a file already applied from another directory does not re-apply", () => {
  // Keyed by basename: a database that already has the file must not run it twice.
  assert.deepEqual(pendingMigrations(["/migrations/0001_a.sql"], ["0001_a.sql"]), []);
});

test("pending migrations are returned in name order", () => {
  assert.deepEqual(
    pendingMigrations(
      ["/migrations/0003_c.sql", "/migrations/0001_a.sql", "/migrations/0002_b.sql"],
      ["0001_a.sql"],
    ),
    [
      { name: "0002_b.sql", path: "/migrations/0002_b.sql" },
      { name: "0003_c.sql", path: "/migrations/0003_c.sql" },
    ],
  );
});

test("non-.sql entries are dropped (readdir also yields subdirectories)", () => {
  assert.equal(isMigrationFile("sub"), false);
  assert.deepEqual(pendingMigrations(["sub", "README.md"], []), []);
});

test("the shop migrations are found in the migrations directory", () => {
  const migrationsDir = join(projectRoot(), "migrations");
  const pending = pendingMigrations(readdirSync(migrationsDir), []);
  assert.ok(pending.some((file) => file.name === "0002_shahoo_foundation.sql"));
  assert.ok(pending.some((file) => file.name === "0004_batch_0501.sql"));
});
