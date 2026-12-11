import type { Sql } from "../../lib/db.ts";
import { migrationName, pendingMigrations } from "../../../scripts/migration-plan.mjs";

let inventory: Promise<string[]> | undefined;

/** Bundle the release inventory; native Node tests use the same root directory. */
export function releaseMigrationNames(): Promise<string[]> {
  inventory ??= (async () => {
    let paths: string[];
    try {
      paths = Object.keys(
        import.meta.glob("/migrations/*.sql", {
          query: "?raw",
          import: "default",
          eager: true,
        }),
      );
    } catch {
      const { readdir } = await import("node:fs/promises");
      paths = await readdir(new URL("../../../migrations/", import.meta.url));
    }
    const names = pendingMigrations(paths, [])
      .map(({ name }) => name)
      .sort();
    if (!names.length) throw new Error("release_inventory_unavailable");
    return names;
  })().catch(() => {
    inventory = undefined;
    throw new Error("release_inventory_unavailable");
  });
  return inventory;
}

/** Read-only, no customer rows. LIMIT 0 also validates required schema and SELECT privileges. */
export async function assertReleaseReady(sql: Pick<Sql, "query">, expected: readonly string[]) {
  if (
    !expected.length ||
    new Set(expected).size !== expected.length ||
    expected.some((name) => migrationName(name) !== name || !name.endsWith(".sql"))
  ) {
    throw new Error("release_inventory_invalid");
  }
  const rows = await sql.query<{ name: string }>(`
    SELECT name,
      (SELECT per_customer_limit FROM public.coupons LIMIT 0) AS coupon_schema,
      (SELECT lease_token FROM public.sms_outbox LIMIT 0) AS sms_schema,
      (SELECT lease_token FROM public.notification_deliveries LIMIT 0) AS alerts_schema
    FROM public._migrations
  `);
  const applied = rows.map((row) => row.name).sort();
  const required = [...expected].sort();
  if (
    applied.length !== required.length ||
    applied.some((name, index) => name !== required[index])
  ) {
    throw new Error("release_schema_incompatible");
  }
}
