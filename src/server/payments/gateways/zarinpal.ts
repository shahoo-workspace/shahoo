/**
 * Zarinpal REST v4 adapter (payment.zarinpal.com / sandbox.zarinpal.com).
 * request.json -> StartPay/{authority} -> callback ?Authority=&Status=OK|NOK -> verify.json.
 * Amount is sent in IRR with currency "IRR".
 */
import {
  asRecord,
  GatewayOutcomeUnknown,
  GatewayRequestRejected,
  lazyFetch,
  postJson,
  validAmountIrr,
  type PaymentGateway,
} from "./types.ts";

export type ZarinpalConfig = { merchantId: string; sandbox: boolean };

/** Documented "payment not completed" codes. Anything else stays unknown. */
const REJECTED_CODES = new Set([-51]);

export function zarinpalGateway(
  config: ZarinpalConfig,
  fetcher: typeof fetch = lazyFetch,
): PaymentGateway {
  const host = config.sandbox ? "https://sandbox.zarinpal.com" : "https://payment.zarinpal.com";
  const errorCode = (payload: Record<string, unknown> | null) => {
    const errors = asRecord(payload?.errors);
    return errors && Number.isSafeInteger(errors.code) ? Number(errors.code) : null;
  };
  return {
    key: "zarinpal",
    label: config.sandbox ? "زرین‌پال (آزمایشی)" : "زرین‌پال",
    canReverifyWithoutCallback: true,
    redirectUrl: (authority) => `${host}/pg/StartPay/${encodeURIComponent(authority)}`,
    async createIntent(input) {
      if (!validAmountIrr(input.amountIrr))
        throw new GatewayRequestRejected("payment_amount_invalid");
      const { status, payload } = await postJson(
        `${host}/pg/v4/payment/request.json`,
        {
          merchant_id: config.merchantId,
          amount: input.amountIrr,
          currency: "IRR",
          callback_url: input.callbackUrl,
          description: input.description.slice(0, 200),
          metadata: {
            order_id: input.orderCode ?? input.clientRefId,
            ...(input.mobile ? { mobile: input.mobile } : {}),
          },
        },
        fetcher,
      );
      if (status >= 500 || status === 408 || status === 429)
        throw new GatewayOutcomeUnknown("zarinpal_request_unknown");
      const data = asRecord(payload?.data);
      const authority = data?.authority;
      if (
        status !== 200 ||
        Number(data?.code) !== 100 ||
        typeof authority !== "string" ||
        !/^[A-Za-z0-9]{10,64}$/.test(authority)
      ) {
        throw new GatewayRequestRejected(
          `zarinpal_request_rejected:${errorCode(payload) ?? status}`,
        );
      }
      return {
        paymentCode: authority,
        redirectUrl: `${host}/pg/StartPay/${encodeURIComponent(authority)}`,
      };
    },
    parseCallback(params) {
      const authority = params.Authority ?? params.authority;
      const reported = (params.Status ?? params.status ?? "").toUpperCase();
      if (
        !authority ||
        !/^[A-Za-z0-9]{10,64}$/.test(authority) ||
        !["OK", "NOK"].includes(reported)
      )
        return null;
      return { paymentCode: authority, reportedOutcome: reported === "OK" ? "success" : "failed" };
    },
    async verify(input) {
      const { status, payload } = await postJson(
        `${host}/pg/v4/payment/verify.json`,
        {
          merchant_id: config.merchantId,
          amount: input.amountIrr,
          authority: input.paymentCode,
        },
        fetcher,
      );
      if (status >= 500 || status === 408 || status === 429)
        throw new GatewayOutcomeUnknown("zarinpal_verify_unknown");
      const data = asRecord(payload?.data);
      const code = Number(data?.code);
      if (status === 200 && (code === 100 || code === 101)) {
        const ref = data?.ref_id;
        if (!(typeof ref === "number" || typeof ref === "string") || !String(ref).trim())
          throw new GatewayOutcomeUnknown("zarinpal_verify_malformed");
        return {
          status: "verified",
          referenceId: String(ref),
          amountIrr: input.amountIrr,
          cardMask: typeof data?.card_pan === "string" ? data.card_pan : null,
        };
      }
      const rejection = errorCode(payload);
      if (rejection !== null && REJECTED_CODES.has(rejection))
        return { status: "rejected", code: `zarinpal:${rejection}` };
      throw new GatewayOutcomeUnknown(`zarinpal_verify_unknown:${rejection ?? status}`);
    },
  };
}
