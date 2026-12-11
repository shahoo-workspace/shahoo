#!/usr/bin/env node
/** Scheduled maintenance entry point. Run with the production service environment. */
import { openDb } from "../src/server/auth/db.ts";
import { releaseExpiredHolds } from "../src/server/commerce/holds.ts";

import { markExpiredPayPingAttempts } from "../src/server/payments/cancellation.ts";
import { deliverReconciliationAlerts } from "../src/server/notify/reconciliation-delivery.ts";
import { recordPaymentReconciliationAlerts } from "../src/server/payments/reconciliation.ts";
import { reconcileGatewayAttempts } from "../src/server/payments/gateway-lifecycle.ts";
import { deliverSmsOutbox } from "../src/server/notify/sms-outbox.ts";

try {
  // Reserve one minute below the host four-minute execution limit.
  const deadline = Date.now() + 180_000;
  const db = await openDb();
  const released = await releaseExpiredHolds(db);
  console.log(`[maintenance] expired inventory holds released: ${released}`);
  const expiredAttempts = await markExpiredPayPingAttempts(db);
  console.log(
    `[maintenance] expired payment deadlines marked for reconciliation: ${expiredAttempts}`,
  );
  const gateway = await reconcileGatewayAttempts(
    db,
    Date.now(),
    Math.min(deadline, Date.now() + 60_000),
  );
  console.log(
    `[maintenance] gateway reconciliation: checked=${gateway.checked} settled=${gateway.settled} failed=${gateway.failed} unknown=${gateway.unknown} expired=${gateway.expired}`,
  );
  const alerts = await recordPaymentReconciliationAlerts(db);
  console.log(`[maintenance] payment reconciliation diagnostics recorded: ${alerts}`);
  const delivery = await deliverReconciliationAlerts(db, { deadline });
  console.log(
    `[maintenance] ops alert transport: enabled=${delivery.enabled ? 1 : 0} queued=${delivery.queued} acknowledged=${delivery.acknowledged} retry=${delivery.retry} dead=${delivery.dead} cancelled=${delivery.cancelled}`,
  );
  const sms = await deliverSmsOutbox(db, { deadline: Math.min(deadline, Date.now() + 60_000) });
  console.log(
    `[maintenance] order sms: enabled=${sms.enabled ? 1 : 0} sent=${sms.sent} retry=${sms.retry} unknown=${sms.unknown} dead=${sms.dead} skipped=${sms.skipped}`,
  );
} catch (error) {
  console.error(
    "[maintenance] failed; inspect worker/database health",
    error instanceof Error ? error.name : "Error",
  );
  process.exitCode = 1;
}
