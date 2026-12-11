/**
 * Zibal adapter (gateway.zibal.ir). Amount is IRR.
 * v1/request -> start/{trackId} -> callback ?success=&trackId=&orderId=&status= -> v1/verify.
 * Merchant "zibal" is Zibal's public sandbox merchant.
 */
import {
  GatewayOutcomeUnknown,
  GatewayRequestRejected,
  lazyFetch,
  postJson,
  validAmountIrr,
  type PaymentGateway,
} from "./types.ts";

export type ZibalConfig = { merchant: string };

export function zibalGateway(
  config: ZibalConfig,
  fetcher: typeof fetch = lazyFetch,
): PaymentGateway {
  const host = "https://gateway.zibal.ir";
  const sandbox = config.merchant === "zibal";
  return {
    key: "zibal",
    label: sandbox ? "زیبال (آزمایشی)" : "زیبال",
    canReverifyWithoutCallback: true,
    redirectUrl: (trackId) => `${host}/start/${encodeURIComponent(trackId)}`,
    async createIntent(input) {
      if (!validAmountIrr(input.amountIrr))
        throw new GatewayRequestRejected("payment_amount_invalid");
      const { status, payload } = await postJson(
        `${host}/v1/request`,
        {
          merchant: config.merchant,
          amount: input.amountIrr,
          callbackUrl: input.callbackUrl,
          description: input.description.slice(0, 200),
          orderId: input.clientRefId,
          ...(input.mobile ? { mobile: input.mobile } : {}),
        },
        fetcher,
      );
      if (status >= 500 || status === 408 || status === 429)
        throw new GatewayOutcomeUnknown("zibal_request_unknown");
      const trackId = payload?.trackId;
      if (
        status !== 200 ||
        Number(payload?.result) !== 100 ||
        !Number.isSafeInteger(trackId) ||
        Number(trackId) <= 0
      ) {
        throw new GatewayRequestRejected(
          `zibal_request_rejected:${String(payload?.result ?? status)}`,
        );
      }
      return { paymentCode: String(trackId), redirectUrl: `${host}/start/${trackId}` };
    },
    parseCallback(params) {
      const trackId = params.trackId ?? "";
      if (!/^\d{1,20}$/.test(trackId)) return null;
      return {
        paymentCode: trackId,
        reportedOutcome: params.success === "1" ? "success" : "failed",
      };
    },
    async verify(input) {
      const trackId = Number(input.paymentCode);
      if (!Number.isSafeInteger(trackId) || trackId <= 0)
        throw new GatewayOutcomeUnknown("zibal_track_invalid");
      const { status, payload } = await postJson(
        `${host}/v1/verify`,
        { merchant: config.merchant, trackId },
        fetcher,
      );
      if (status >= 500 || status === 408 || status === 429 || !payload)
        throw new GatewayOutcomeUnknown("zibal_verify_unknown");
      const result = Number(payload.result);
      if (result === 100 || result === 201) {
        // 201 (already verified) may omit details; require the amount when present.
        if (payload.amount !== undefined && Number(payload.amount) !== input.amountIrr)
          throw new GatewayOutcomeUnknown("zibal_amount_mismatch");
        const ref = payload.refNumber ?? payload.trackId ?? trackId;
        return {
          status: "verified",
          referenceId: `zibal-${String(ref)}`,
          amountIrr: input.amountIrr,
          cardMask: typeof payload.cardNumber === "string" ? payload.cardNumber : null,
        };
      }
      // 202: payment failed or cancelled by the payer (documented terminal state).
      if (result === 202) return { status: "rejected", code: "zibal:202" };
      throw new GatewayOutcomeUnknown(
        `zibal_verify_unknown:${Number.isFinite(result) ? result : status}`,
      );
    },
  };
}
