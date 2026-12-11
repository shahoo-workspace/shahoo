import assert from "node:assert/strict";
import test from "node:test";
import { createPayPingIntent } from "./payping.ts";
import { payPingReversalEnabled, reverseVerifiedPayPing } from "./payping-reverse.ts";
const input = {
  apiKey: "synthetic-only",
  paymentCode: "synthetic-code",
  paymentRefId: 12345,
  clientRefId: "synthetic-client",
  amountIrr: 1000,
  createdAt: new Date(Date.now() - 60000),
};
const proof = () => ({
  code: input.paymentCode,
  clientRefId: input.clientRefId,
  paymentRefId: input.paymentRefId,
  amount: 100,
  reversedDate: new Date().toISOString(),
});
test("reversal gate is separately opt-in and new-intent option leaves the default request unchanged", async () => {
  const env = {
    NODE_ENV: "production",
    PAYMENT_PROVIDER: "payping",
    PAYPING_LIVE: "1",
    PAYPING_API_KEY: input.apiKey,
    PAYPING_RETURN_URL: "https://shop.example/callback",
  };
  assert.equal(payPingReversalEnabled(env), false);
  assert.equal(payPingReversalEnabled({ ...env, PAYPING_REVERSAL_ENABLED: "true" }), false);
  assert.equal(payPingReversalEnabled({ ...env, PAYPING_REVERSAL_ENABLED: "1" }), true);
  assert.equal(
    payPingReversalEnabled({ ...env, PAYPING_REVERSAL_ENABLED: "1", PAYPING_LIVE: "0" }),
    false,
  );
  for (const isReversible of [undefined, false, true]) {
    await createPayPingIntent(
      { apiKey: input.apiKey, returnUrl: env.PAYPING_RETURN_URL },
      {
        amountIrr: input.amountIrr,
        clientRefId: input.clientRefId,
        description: "Synthetic",
        isReversible,
      },
      async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        assert.equal(body.isReversible, isReversible === true ? true : undefined);
        return Response.json({
          paymentCode: input.paymentCode,
          amount: 100,
          url: "https://api.payping.ir/v3/pay/start/synthetic-code",
        });
      },
    );
  }
});
test("only original full-reversal identity and amount with a bounded UTC result confirms", async () => {
  const answer = proof();
  const result = await reverseVerifiedPayPing(input, async (url, init) => {
    assert.equal(url, "https://api.payping.ir/v3/pay/reverse");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      paymentCode: input.paymentCode,
      paymentRefId: input.paymentRefId,
    });
    return Response.json({
      ...answer,
      payerName: "synthetic-private",
      cardNo: "synthetic-private",
    });
  });
  assert.deepEqual(result, { confirmed: true, reversedAt: answer.reversedDate });
});
test("mismatched or ambiguous reversal responses never confirm or expose private fields", async () => {
  for (const patch of [
    { code: "other" },
    { clientRefId: "other" },
    { amount: 1000 },
    { paymentRefId: 5 },
    { paymentRefId: "12345" },
    { reversedDate: null },
    { reversedDate: "2026-01-01" },
    { reversedDate: "not-a-date" },
    { reversedDate: "1990-01-01T00:00:00Z" },
    { reversedDate: new Date(Date.now() + 300000).toISOString() },
    { sharedPaymentItems: [{}] },
  ]) {
    assert.deepEqual(
      await reverseVerifiedPayPing(input, async () => Response.json({ ...proof(), ...patch })),
      { confirmed: false },
    );
  }
});
test("non200, malformed, oversized and transport outcomes remain unknown without retries", async () => {
  for (const response of [
    new Response(null, { status: 204 }),
    new Response("synthetic-private", { status: 500 }),
    new Response("{broken"),
    new Response("x".repeat(65537)),
    Response.json([]),
  ]) {
    let calls = 0;
    assert.deepEqual(
      await reverseVerifiedPayPing(input, async () => {
        calls++;
        return response;
      }),
      { confirmed: false },
    );
    assert.equal(calls, 1);
  }
  assert.deepEqual(
    await reverseVerifiedPayPing(input, async () => {
      throw new Error("synthetic-private");
    }),
    { confirmed: false },
  );
});
