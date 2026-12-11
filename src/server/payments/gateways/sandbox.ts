/**
 * Local sandbox gateway for staging/VPS rehearsals without real money.
 *
 * The "bank page" is /payment/sandbox/$code inside SHAHOO. Only a signed-in
 * admin with orders.write can approve or decline there, so a customer can never
 * mark an order paid by themselves even if the sandbox is left on. The decision
 * is carried back to the callback as an HMAC signature (PAYMENT_SANDBOX_SECRET).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { GatewayOutcomeUnknown, type PaymentGateway } from "./types.ts";

export const SANDBOX_CODE = /^sbx-[0-9a-f-]{36}$/;

export function sandboxSignature(
  secret: string,
  paymentCode: string,
  amountIrr: number,
  outcome: "success" | "failed",
): string {
  return createHmac("sha256", secret)
    .update(`${paymentCode}|${amountIrr}|${outcome}`)
    .digest("hex");
}

function sameSignature(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export function sandboxGateway(secret: string): PaymentGateway {
  return {
    key: "sandbox",
    label: "درگاه آزمایشی (بدون پول واقعی)",
    canReverifyWithoutCallback: false,
    redirectUrl: (code) => `/payment/sandbox/${encodeURIComponent(code)}`,
    async createIntent() {
      const paymentCode = `sbx-${crypto.randomUUID()}`;
      return { paymentCode, redirectUrl: `/payment/sandbox/${paymentCode}` };
    },
    parseCallback(params) {
      const code = params.code ?? "";
      const outcome =
        params.status === "success" ? "success" : params.status === "failed" ? "failed" : null;
      if (!SANDBOX_CODE.test(code) || !outcome || !/^[0-9a-f]{64}$/.test(params.sig ?? ""))
        return null;
      return { paymentCode: code, reportedOutcome: outcome, evidence: `${outcome}:${params.sig}` };
    },
    async verify(input) {
      const [outcome, sig] = (input.evidence ?? "").split(":");
      if ((outcome !== "success" && outcome !== "failed") || !sig) {
        throw new GatewayOutcomeUnknown("sandbox_evidence_missing");
      }
      if (
        !sameSignature(sig, sandboxSignature(secret, input.paymentCode, input.amountIrr, outcome))
      ) {
        throw new GatewayOutcomeUnknown("sandbox_signature_invalid");
      }
      return outcome === "success"
        ? {
            status: "verified",
            referenceId: `sandbox-${input.paymentCode.slice(4, 16)}`,
            amountIrr: input.amountIrr,
            cardMask: "6037-99**-****-0000",
          }
        : { status: "rejected", code: "sandbox:declined" };
    },
  };
}
