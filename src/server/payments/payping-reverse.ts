import { payPingConfigured, paymentAmountToPayPingToman, type RecoveryAttempt } from "./payping.ts";
import { readBoundedPayPingJson } from "./payping-cancel.ts";
export const PAYPING_REVERSAL_PREFIX = "payping_reversal_";
export const PAYPING_REVERSAL_REQUESTED = "payping_reversal_requested";
export const REVERSAL_LOCAL_WINDOW_MS = 25 * 60_000;

/** Separate opt-in for new-intent reversibility AND later compensation. */
export function payPingReversalEnabled(env: NodeJS.ProcessEnv = process.env) {
  return payPingConfigured(env) && env.PAYPING_REVERSAL_ENABLED === "1";
}
export function payPingReversalFenced(error: string | null) {
  return error?.startsWith(PAYPING_REVERSAL_PREFIX) ?? false;
}
export function payPingReversalCandidate(
  attempt: RecoveryAttempt & {
    verificationPaymentRefId: number | null;
    verifiedAmountIrr: number | null;
    createdAt: Date | string;
  },
  order: { paymentStatus: string; status: string; totalIrr: number },
  reversibleRequested: boolean,
  now = Date.now(),
) {
  const created = new Date(attempt.createdAt).getTime();
  return (
    reversibleRequested &&
    attempt.provider === "payping" &&
    attempt.state === "local_settlement_pending" &&
    order.paymentStatus === "unpaid" &&
    ["awaiting_payment", "expired"].includes(order.status) &&
    attempt.reconciliationRequired &&
    Boolean(attempt.verifiedAt && attempt.providerPaymentCode) &&
    Number.isSafeInteger(attempt.verificationPaymentRefId) &&
    Number(attempt.verificationPaymentRefId) > 0 &&
    attempt.providerReferenceId === String(attempt.verificationPaymentRefId) &&
    attempt.verifiedAmountIrr === attempt.amountIrr &&
    Number.isSafeInteger(attempt.amountIrr) &&
    attempt.amountIrr > 0 &&
    attempt.amountIrr % 10 === 0 &&
    attempt.amountIrr === order.totalIrr &&
    attempt.currency === "IRR" &&
    attempt.providerAmountToman === attempt.amountIrr / 10 &&
    Number.isFinite(created) &&
    created <= now &&
    now - created <= REVERSAL_LOCAL_WINDOW_MS
  );
}
export type ReversalProof = { confirmed: true; reversedAt: string } | { confirmed: false };

/** Bound the original v3 response; never return/persist/log its private payload. */
export async function reverseVerifiedPayPing(
  input: {
    apiKey: string;
    paymentCode: string;
    paymentRefId: number;
    clientRefId: string;
    amountIrr: number;
    createdAt: Date;
  },
  fetcher: typeof fetch = fetch,
): Promise<ReversalProof> {
  try {
    const amount = paymentAmountToPayPingToman(input.amountIrr);
    if (
      !input.apiKey ||
      !input.paymentCode ||
      input.paymentCode.length > 100 ||
      !Number.isSafeInteger(input.paymentRefId) ||
      input.paymentRefId <= 0
    )
      return { confirmed: false };
    const response = await fetcher("https://api.payping.ir/v3/pay/reverse", {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: `Bearer ${input.apiKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ paymentCode: input.paymentCode, paymentRefId: input.paymentRefId }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);
      return { confirmed: false };
    }
    const value = await readBoundedPayPingJson(response);
    if (
      !value ||
      value.code !== input.paymentCode ||
      value.clientRefId !== input.clientRefId ||
      value.paymentRefId !== input.paymentRefId ||
      value.amount !== amount ||
      typeof value.reversedDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value.reversedDate) ||
      (value.sharedPaymentItems !== undefined &&
        value.sharedPaymentItems !== null &&
        (!Array.isArray(value.sharedPaymentItems) || value.sharedPaymentItems.length > 0))
    )
      return { confirmed: false };
    const when = Date.parse(value.reversedDate);
    if (!Number.isFinite(when) || when < input.createdAt.getTime() || when > Date.now() + 120_000)
      return { confirmed: false };
    return { confirmed: true, reversedAt: new Date(when).toISOString() };
  } catch {
    return { confirmed: false };
  }
}
