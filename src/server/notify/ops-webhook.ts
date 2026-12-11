import { createHmac } from "node:crypto";
export type OpsWebhookConfig = { url: string; key: string };
/** Trusted server configuration only. No public API or queued row can select a target/key. */
export function opsWebhookConfig(env: NodeJS.ProcessEnv = process.env): OpsWebhookConfig | null {
  const enabled = env.SHAHOO_OPS_ALERT_WEBHOOK_ENABLED;
  if (enabled === undefined || enabled === "" || enabled === "0") return null;
  try {
    if (enabled !== "1") throw new Error();
    const url = new URL(env.SHAHOO_OPS_ALERT_WEBHOOK_URL ?? "");
    const localTest =
      env.NODE_ENV === "test" &&
      env.SHAHOO_OPS_ALERT_TEST_LOCAL === "1" &&
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1";
    if (
      (!localTest && (env.NODE_ENV !== "production" || url.protocol !== "https:")) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
    const key = env.SHAHOO_OPS_ALERT_WEBHOOK_KEY ?? "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) throw new Error();
    return { url: url.href, key };
  } catch {
    const error = new Error("ops_alert_configuration_invalid");
    error.name = "OpsAlertConfigurationError";
    throw error;
  }
}
export type OpsAlertPayload = {
  version: 1;
  event: "payment.reconciliation";
  id: string;
  stage: "new" | "aged";
  attemptId: string;
  occurredAt: string;
};
export async function sendOpsAlert(
  config: OpsWebhookConfig,
  payload: OpsAlertPayload,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
) {
  const body = JSON.stringify(payload),
    timestamp = String(Math.floor(now / 1000));
  const signature = createHmac("sha256", config.key).update(`${timestamp}.${body}`).digest("hex");
  try {
    const response = await fetcher(config.url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
      headers: {
        "content-type": "application/json",
        "x-shahoo-event-id": payload.id,
        "x-shahoo-timestamp": timestamp,
        "x-shahoo-signature": `v1=${signature}`,
      },
      body,
    });
    void response.body?.cancel().catch(() => undefined);
    // Receiver contract:204 only after durable acceptance/deduplication of this stable event.
    return response.status === 204 ? ("acknowledged" as const) : ("http_unconfirmed" as const);
  } catch {
    return "transport_unknown" as const;
  }
}
