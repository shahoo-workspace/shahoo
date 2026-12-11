import assert from "node:assert/strict";
import test from "node:test";
import {
  gatewayCallbackUrl,
  onlinePaymentInfo,
  resolveGateway,
  resolveGatewayByKey,
} from "./index.ts";
import { sandboxGateway, sandboxSignature } from "./sandbox.ts";
import { GatewayOutcomeUnknown, GatewayRequestRejected } from "./types.ts";
import { zarinpalGateway } from "./zarinpal.ts";
import { zibalGateway } from "./zibal.ts";

const MERCHANT = "00000000-0000-4000-8000-000000000000";
const AUTHORITY = "A0000000000000000000000000000012345";

function json(status: number, value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function recorder(responses: Response[]) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    return next;
  };
  return { calls, fetcher };
}

test("registry fails closed: no gateway without merchant, live flag or https APP_URL", () => {
  assert.equal(resolveGateway({} as NodeJS.ProcessEnv), null);
  assert.equal(
    resolveGateway({
      PAYMENT_PROVIDER: "zarinpal",
      ZARINPAL_MERCHANT_ID: MERCHANT,
      APP_URL: "https://shop.example",
    } as NodeJS.ProcessEnv),
    null,
    "real money needs production + PAYMENT_LIVE",
  );
  assert.equal(
    resolveGateway({
      NODE_ENV: "production",
      PAYMENT_LIVE: "1",
      PAYMENT_PROVIDER: "zarinpal",
      ZARINPAL_MERCHANT_ID: "bad",
      APP_URL: "https://shop.example",
    } as NodeJS.ProcessEnv),
    null,
  );
  assert.equal(
    resolveGateway({
      NODE_ENV: "production",
      PAYMENT_LIVE: "1",
      PAYMENT_PROVIDER: "zarinpal",
      ZARINPAL_MERCHANT_ID: MERCHANT,
      APP_URL: "http://shop.example",
    } as NodeJS.ProcessEnv),
    null,
    "live needs https",
  );
  assert.equal(
    resolveGateway({
      NODE_ENV: "production",
      PAYMENT_LIVE: "1",
      PAYMENT_PROVIDER: "zarinpal",
      ZARINPAL_MERCHANT_ID: MERCHANT,
      APP_URL: "https://shop.example",
    } as NodeJS.ProcessEnv)?.key,
    "zarinpal",
  );
  assert.equal(
    resolveGateway({
      PAYMENT_PROVIDER: "zarinpal",
      ZARINPAL_SANDBOX: "1",
      ZARINPAL_MERCHANT_ID: MERCHANT,
      APP_URL: "http://10.0.0.5:3000",
    } as NodeJS.ProcessEnv)?.label.includes("آزمایشی"),
    true,
  );
  assert.equal(
    resolveGateway({
      PAYMENT_PROVIDER: "zibal",
      ZIBAL_MERCHANT: "zibal",
      APP_URL: "https://shop.example",
    } as NodeJS.ProcessEnv)?.key,
    "zibal",
  );
  assert.equal(
    resolveGateway({
      PAYMENT_PROVIDER: "zibal",
      ZIBAL_MERCHANT: "real-merchant",
      APP_URL: "https://shop.example",
    } as NodeJS.ProcessEnv),
    null,
  );
});

test("sandbox gateway needs a long secret and an explicit production opt-in", () => {
  const secret = "s".repeat(32);
  assert.equal(
    resolveGateway({
      PAYMENT_PROVIDER: "sandbox",
      PAYMENT_SANDBOX_SECRET: "short",
      APP_URL: "https://x.example",
    } as NodeJS.ProcessEnv),
    null,
  );
  assert.equal(
    resolveGateway({
      NODE_ENV: "production",
      PAYMENT_PROVIDER: "sandbox",
      PAYMENT_SANDBOX_SECRET: secret,
      APP_URL: "https://x.example",
    } as NodeJS.ProcessEnv),
    null,
  );
  assert.equal(
    resolveGateway({
      NODE_ENV: "production",
      PAYMENT_SANDBOX_ALLOW_PRODUCTION: "1",
      PAYMENT_PROVIDER: "sandbox",
      PAYMENT_SANDBOX_SECRET: secret,
      APP_URL: "https://x.example",
    } as NodeJS.ProcessEnv)?.key,
    "sandbox",
  );
  assert.equal(
    onlinePaymentInfo({
      PAYMENT_PROVIDER: "sandbox",
      PAYMENT_SANDBOX_SECRET: secret,
      APP_URL: "http://localhost:8080",
    } as NodeJS.ProcessEnv)?.sandbox,
    true,
  );
});

test("callback URL is derived only from APP_URL and by-key resolution ignores the active selection", () => {
  assert.equal(
    gatewayCallbackUrl("zibal", { APP_URL: "https://shop.example/" } as NodeJS.ProcessEnv),
    "https://shop.example/api/payment/gateway/zibal/callback",
  );
  assert.equal(
    gatewayCallbackUrl("zibal", { APP_URL: "https://user:pw@shop.example" } as NodeJS.ProcessEnv),
    null,
  );
  const env = {
    PAYMENT_PROVIDER: "zarinpal",
    ZIBAL_MERCHANT: "zibal",
    APP_URL: "https://shop.example",
  } as NodeJS.ProcessEnv;
  assert.equal(resolveGatewayByKey("zibal", env)?.key, "zibal");
  assert.equal(resolveGatewayByKey("unknown", env), null);
});

test("Zarinpal request sends IRR and returns StartPay URL; verify maps 100/101/-51/unknown", async () => {
  const { calls, fetcher } = recorder([
    json(200, { data: { code: 100, authority: AUTHORITY }, errors: [] }),
    json(200, { data: { code: 100, ref_id: 987654, card_pan: "6037-99**-****-1234" }, errors: [] }),
    json(200, { data: { code: 101, ref_id: 987654 }, errors: [] }),
    json(422, { data: [], errors: { code: -51, message: "failed" } }),
    json(422, { data: [], errors: { code: -9, message: "validation" } }),
    json(503, {}),
  ]);
  const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false }, fetcher);
  const intent = await gateway.createIntent({
    amountIrr: 125_000,
    clientRefId: "ref",
    description: "order",
    callbackUrl: "https://shop.example/cb",
    mobile: "09120000000",
  });
  assert.equal(intent.redirectUrl, `https://payment.zarinpal.com/pg/StartPay/${AUTHORITY}`);
  assert.deepEqual(
    [calls[0].body.amount, calls[0].body.currency, calls[0].body.merchant_id],
    [125_000, "IRR", MERCHANT],
  );
  assert.deepEqual(await gateway.verify({ amountIrr: 125_000, paymentCode: AUTHORITY }), {
    status: "verified",
    referenceId: "987654",
    amountIrr: 125_000,
    cardMask: "6037-99**-****-1234",
  });
  assert.equal(
    (await gateway.verify({ amountIrr: 125_000, paymentCode: AUTHORITY })).status,
    "verified",
  );
  assert.deepEqual(await gateway.verify({ amountIrr: 125_000, paymentCode: AUTHORITY }), {
    status: "rejected",
    code: "zarinpal:-51",
  });
  await assert.rejects(
    gateway.verify({ amountIrr: 125_000, paymentCode: AUTHORITY }),
    GatewayOutcomeUnknown,
  );
  await assert.rejects(
    gateway.verify({ amountIrr: 125_000, paymentCode: AUTHORITY }),
    GatewayOutcomeUnknown,
  );
  assert.deepEqual(gateway.parseCallback({ Authority: AUTHORITY, Status: "NOK" }), {
    paymentCode: AUTHORITY,
    reportedOutcome: "failed",
  });
  assert.equal(gateway.parseCallback({ Authority: "../x", Status: "OK" }), null);
});

test("Zarinpal request rejection and network failure are distinguishable", async () => {
  const rejected = zarinpalGateway(
    { merchantId: MERCHANT, sandbox: true },
    recorder([json(400, { data: [], errors: { code: -11 } })]).fetcher,
  );
  await assert.rejects(
    rejected.createIntent({
      amountIrr: 10_000,
      clientRefId: "r",
      description: "d",
      callbackUrl: "http://x/cb",
    }),
    GatewayRequestRejected,
  );
  const offline = zarinpalGateway({ merchantId: MERCHANT, sandbox: true }, async () => {
    throw new Error("down");
  });
  await assert.rejects(
    offline.createIntent({
      amountIrr: 10_000,
      clientRefId: "r",
      description: "d",
      callbackUrl: "http://x/cb",
    }),
    GatewayOutcomeUnknown,
  );
  await assert.rejects(
    offline.createIntent({
      amountIrr: 10,
      clientRefId: "r",
      description: "d",
      callbackUrl: "http://x/cb",
    }),
    GatewayRequestRejected,
    "amount below minimum",
  );
});

test("Zibal request/verify contract: 100 and 201 verified, 202 rejected, amount mismatch unknown", async () => {
  const { calls, fetcher } = recorder([
    json(200, { result: 100, trackId: 3714061657 }),
    json(200, { result: 100, amount: 50_000, refNumber: 12345, cardNumber: "62741****44" }),
    json(200, { result: 201 }),
    json(200, { result: 202 }),
    json(200, { result: 100, amount: 49_990 }),
  ]);
  const gateway = zibalGateway({ merchant: "zibal" }, fetcher);
  const intent = await gateway.createIntent({
    amountIrr: 50_000,
    clientRefId: "ref-1",
    description: "d",
    callbackUrl: "https://shop.example/cb",
  });
  assert.equal(intent.redirectUrl, "https://gateway.zibal.ir/start/3714061657");
  assert.equal(calls[0].body.merchant, "zibal");
  assert.equal(
    (await gateway.verify({ amountIrr: 50_000, paymentCode: intent.paymentCode })).status,
    "verified",
  );
  assert.equal(
    (await gateway.verify({ amountIrr: 50_000, paymentCode: intent.paymentCode })).status,
    "verified",
  );
  assert.deepEqual(await gateway.verify({ amountIrr: 50_000, paymentCode: intent.paymentCode }), {
    status: "rejected",
    code: "zibal:202",
  });
  await assert.rejects(
    gateway.verify({ amountIrr: 50_000, paymentCode: intent.paymentCode }),
    GatewayOutcomeUnknown,
  );
  assert.deepEqual(gateway.parseCallback({ success: "1", trackId: "3714061657", status: "2" }), {
    paymentCode: "3714061657",
    reportedOutcome: "success",
  });
});

test("sandbox verification requires the staff-issued signature for the exact amount", async () => {
  const secret = "x".repeat(40);
  const gateway = sandboxGateway(secret);
  const { paymentCode } = await gateway.createIntent({
    amountIrr: 20_000,
    clientRefId: "r",
    description: "d",
    callbackUrl: "/cb",
  });
  const sig = sandboxSignature(secret, paymentCode, 20_000, "success");
  const parsed = gateway.parseCallback({ code: paymentCode, status: "success", sig });
  assert.ok(parsed);
  assert.equal(
    (await gateway.verify({ amountIrr: 20_000, paymentCode, evidence: parsed.evidence })).status,
    "verified",
  );
  await assert.rejects(
    gateway.verify({ amountIrr: 30_000, paymentCode, evidence: parsed.evidence }),
    GatewayOutcomeUnknown,
    "amount bound into signature",
  );
  await assert.rejects(
    gateway.verify({ amountIrr: 20_000, paymentCode }),
    GatewayOutcomeUnknown,
    "no evidence",
  );
  const forged = gateway.parseCallback({
    code: paymentCode,
    status: "success",
    sig: sandboxSignature("y".repeat(40), paymentCode, 20_000, "success"),
  });
  await assert.rejects(
    gateway.verify({ amountIrr: 20_000, paymentCode, evidence: forged!.evidence }),
    GatewayOutcomeUnknown,
  );
  const declined = gateway.parseCallback({
    code: paymentCode,
    status: "failed",
    sig: sandboxSignature(secret, paymentCode, 20_000, "failed"),
  });
  assert.equal(
    (await gateway.verify({ amountIrr: 20_000, paymentCode, evidence: declined!.evidence })).status,
    "rejected",
  );
});
