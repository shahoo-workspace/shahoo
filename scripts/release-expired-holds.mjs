#!/usr/bin/env node
/** Scheduled maintenance entry point. Run with the production service environment. */
import { openDb } from "../src/server/auth/db.ts";
import { releaseExpiredHolds } from "../src/server/commerce/holds.ts";

import { recordPaymentReconciliationAlerts } from "../src/server/payments/reconciliation.ts";

try {
  const db = await openDb();
  const released = await releaseExpiredHolds(db);
  console.log(`[maintenance] expired inventory holds released: ${released}`);
  const alerts = await recordPaymentReconciliationAlerts(db);
  console.log(`[maintenance] payment reconciliation diagnostics recorded: ${alerts}`);
} catch (error) {
  console.error("[maintenance] failed; inspect worker/database health", error instanceof Error ? error.name : "Error");
  process.exitCode = 1;
}
