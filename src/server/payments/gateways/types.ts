/**
 * Provider-neutral payment gateway contract.
 *
 * Safety rules shared by every adapter (same posture as the PayPing lifecycle):
 *  - Amounts are integer IRR inside SHAHOO; adapters convert if the gateway needs Toman.
 *  - A callback is never proof of payment. Only `verify()` returning `verified`
 *    with the exact amount/code can settle an order.
 *  - Network errors, timeouts, 5xx, malformed bodies and unknown provider codes
 *    throw `GatewayOutcomeUnknown`; they never become a rejection.
 *  - `rejected` is returned only for documented "not paid / cancelled" codes.
 */
export type GatewayKey = "payping" | "zarinpal" | "zibal" | "sandbox";

export type GatewayIntentInput = {
  amountIrr: number;
  clientRefId: string;
  description: string;
  callbackUrl: string;
  mobile?: string | null;
  orderCode?: string;
};
export type GatewayIntent = { paymentCode: string; redirectUrl: string };

/** What the browser brought back. `evidence` is adapter-private (e.g. a sandbox signature). */
export type GatewayCallback = {
  paymentCode: string;
  reportedOutcome: "success" | "failed";
  evidence?: string;
};

export type GatewayVerifyResult =
  | { status: "verified"; referenceId: string; amountIrr: number; cardMask?: string | null }
  | { status: "rejected"; code: string };

export interface PaymentGateway {
  key: Exclude<GatewayKey, "payping">;
  label: string;
  /** True when this gateway may re-verify by paymentCode alone (worker reconciliation). */
  canReverifyWithoutCallback: boolean;
  createIntent(input: GatewayIntentInput): Promise<GatewayIntent>;
  redirectUrl(paymentCode: string): string;
  parseCallback(params: Record<string, string>): GatewayCallback | null;
  verify(input: {
    amountIrr: number;
    paymentCode: string;
    evidence?: string;
  }): Promise<GatewayVerifyResult>;
}

export class GatewayOutcomeUnknown extends Error {
  constructor(code = "gateway_outcome_unknown") {
    super(code);
    this.name = "GatewayOutcomeUnknown";
  }
}

export class GatewayRequestRejected extends Error {
  constructor(code = "gateway_request_rejected") {
    super(code);
    this.name = "GatewayRequestRejected";
  }
}

export const lazyFetch: typeof fetch = (input, init) => fetch(input, init);

/** POST JSON; transport problems are "unknown". Returns status + parsed body (or null). */
export async function postJson(
  url: string,
  body: unknown,
  fetcher: typeof fetch,
  headers: Record<string, string> = {},
) {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json", accept: "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GatewayOutcomeUnknown("gateway_network_unknown");
  }
  let payload: Record<string, unknown> | null = null;
  try {
    const value = await response.json();
    payload =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
  } catch {
    payload = null;
  }
  return { status: response.status, payload };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function validAmountIrr(amountIrr: number): boolean {
  return Number.isSafeInteger(amountIrr) && amountIrr >= 1_000 && amountIrr <= 5_000_000_000;
}
