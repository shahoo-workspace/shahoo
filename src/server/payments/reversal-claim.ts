import { and, eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.ts";
import { auditLogs } from "../db/schema.ts";
/** An order-scoped financial fence survives flag disable and protects every capture path.
 * Read the established audit table directly, including older non-PayPing test schemas. */
export async function hasPayPingReversalClaim(db: Pick<AppDatabase, "select">, orderId: string) {
  const [claim] = await db
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.entityType, "order"),
        eq(auditLogs.entityId, orderId),
        eq(auditLogs.action, "payment.reversal_requested"),
      ),
    )
    .limit(1);
  return Boolean(claim);
}
