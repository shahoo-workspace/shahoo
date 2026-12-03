import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { createHealthHandler } from "@/server/health";

const GET = createHealthHandler(async () => {
  const sql = await getSql();
  await sql`SELECT 1 as alive`;
});

export const Route = createFileRoute("/api/health")({ server: { handlers: { GET } } });
