import { payPingConfigured, type PayPingConfig } from "./payping.ts";

export const PAYPING_CANCEL_REQUESTED = "payping_cancel_requested";

/** A new financial operation is opt-in; enabling ordinary payments never enables it. */
export function payPingCancellationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return payPingConfigured(env) && env.PAYPING_CANCEL_ENABLED === "1";
}

/** Private report payloads are bounded and discarded, never logged/persisted/returned. */
export async function readBoundedPayPingJson(
  response: Response,
): Promise<Record<string, unknown> | null> {
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 64 * 1024) return null;
      chunks.push(value);
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export type CancellationProof =
  { confirmed: true } | { confirmed: false; reason: "not_unused" | "unknown" };

/** Official v3 report + DELETE204 only. Never classifies bank callbacks/errors as no-charge. */
export async function withdrawUnusedPayPingIntent(
  config: PayPingConfig,
  input: { paymentCode: string; clientRefId: string },
  fetcher: typeof fetch = fetch,
): Promise<CancellationProof> {
  if (
    !config.apiKey ||
    !input.paymentCode ||
    input.paymentCode.length > 100 ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(input.clientRefId)
  ) {
    return { confirmed: false, reason: "unknown" };
  }
  try {
    const report = await fetcher(
      `https://api.payping.ir/v3/report/${encodeURIComponent(input.paymentCode)}`,
      {
        method: "GET",
        redirect: "error",
        headers: { authorization: `Bearer ${config.apiKey}`, accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      },
    );
    const value = await readBoundedPayPingJson(report);
    if (!value) return { confirmed: false, reason: "unknown" };
    if (
      value.code !== input.paymentCode ||
      value.clientRefId !== input.clientRefId ||
      value.version !== 2 ||
      value.paymentStatus !== 0 ||
      !Array.isArray(value.tries) ||
      value.tries.length !== 0
    ) {
      return { confirmed: false, reason: "not_unused" };
    }
    // Do not interpret the report amount: its unit description conflicts with the overview.
    const removed = await fetcher("https://api.payping.ir/v3/pay", {
      method: "DELETE",
      redirect: "error",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ paymentCode: input.paymentCode }),
      signal: AbortSignal.timeout(8000),
    });
    void removed.body?.cancel().catch(() => undefined);
    return removed.status === 204 ? { confirmed: true } : { confirmed: false, reason: "unknown" };
  } catch {
    return { confirmed: false, reason: "unknown" };
  }
}
