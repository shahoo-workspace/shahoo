#!/usr/bin/env node
/** Scheduled maintenance entry point. Run with the production service environment. */
import { openDb } from "../src/server/auth/db.ts";
import { releaseExpiredHolds } from "../src/server/commerce/holds.ts";

import { markExpiredPayPingAttempts } from "../src/server/payments/cancellation.ts";
import { deliverReconciliationAlerts } from "../src/server/notify/reconciliation-delivery.ts";
import { recordPaymentReconciliationAlerts } from "../src/server/payments/reconciliation.ts";

try {
  const db = await openDb();
  const released = await releaseExpiredHolds(db);
  console.log(`[maintenance] expired inventory holds released: ${released}`);
  const expiredAttempts = await markExpiredPayPingAttempts(db);
  console.log(`[maintenance] expired payment deadlines marked for reconciliation: ${expiredAttempts}`);
  const alerts = await recordPaymentReconciliationAlerts(db);
  console.log(`[maintenance] payment reconciliation diagnostics recorded: ${alerts}`);
  const delivery = await deliverReconciliationAlerts(db);
  console.log(`[maintenance] ops alert transport: enabled=${delivery.enabled ? 1 : 0} queued=${delivery.queued} acknowledged=${delivery.acknowledged} retry=${delivery.retry} dead=${delivery.dead} cancelled=${delivery.cancelled}`);
} catch (error) {
  console.error("[maintenance] failed; inspect worker/database health", error instanceof Error ? error.name : "Error");
  process.exitCode = 1;
}
