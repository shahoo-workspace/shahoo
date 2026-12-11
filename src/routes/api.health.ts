import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { assertReleaseReady, releaseMigrationNames } from "@/server/db/release-readiness";
import { createHealthHandler } from "@/server/health";

const GET = createHealthHandler(async () => {
  const sql = await getSql();
  await assertReleaseReady(sql, await releaseMigrationNames());
});

export const Route = createFileRoute("/api/health")({ server: { handlers: { GET } } });
