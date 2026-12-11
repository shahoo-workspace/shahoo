import assert from "node:assert/strict";
import test from "node:test";
import { payPingCancellationEnabled, withdrawUnusedPayPingIntent } from "./payping-cancel.ts";
const config = { apiKey: "synthetic-only", returnUrl: "https://shop.example/callback" };
const input = { paymentCode: "synthetic-code", clientRefId: "synthetic-ref" };
const report = {
  code: input.paymentCode,
  clientRefId: input.clientRefId,
  version: 2,
  paymentStatus: 0,
  tries: [],
};

test("unused-intent cancellation requires its own explicit flag and ordinary provider gates", () => {
  const env = {
    NODE_ENV: "production",
    PAYMENT_PROVIDER: "payping",
    PAYPING_LIVE: "1",
    PAYPING_API_KEY: config.apiKey,
    PAYPING_RETURN_URL: config.returnUrl,
  };
  assert.equal(payPingCancellationEnabled(env), false);
  assert.equal(payPingCancellationEnabled({ ...env, PAYPING_CANCEL_ENABLED: "true" }), false);
  assert.equal(payPingCancellationEnabled({ ...env, PAYPING_CANCEL_ENABLED: "1" }), true);
  assert.equal(
    payPingCancellationEnabled({ ...env, PAYPING_CANCEL_ENABLED: "1", PAYPING_LIVE: "0" }),
    false,
  );
});
test("matching v3 ready intent with zero tries and DELETE204 is the only confirmation", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push(`${options?.method} ${url}`);
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal);
    if (options?.method === "GET")
      return Response.json({ ...report, payerName: "synthetic-private" });
    assert.deepEqual(JSON.parse(String(options?.body)), { paymentCode: input.paymentCode });
    return new Response(null, { status: 204 });
  };
  assert.deepEqual(await withdrawUnusedPayPingIntent(config, input, fetcher), { confirmed: true });
  assert.deepEqual(calls, [
    `GET https://api.payping.ir/v3/report/${input.paymentCode}`,
    "DELETE https://api.payping.ir/v3/pay",
  ]);
});
test("bank attempts, non-ready statuses, missing/mismatched identity or version never issue DELETE", async () => {
  for (const patch of [
    { code: "other" },
    { clientRefId: "other" },
    { version: 1 },
    { tries: [{}] },
    { tries: undefined },
    ...[5, 10, 15, 20, 25, 30].map((paymentStatus) => ({ paymentStatus })),
  ]) {
    let calls = 0;
    const result = await withdrawUnusedPayPingIntent(config, input, async (_url, options) => {
      calls++;
      assert.equal(options?.method, "GET");
      return Response.json({ ...report, ...patch });
    });
    assert.deepEqual(result, { confirmed: false, reason: "not_unused" });
    assert.equal(calls, 1);
  }
});
test("DELETE errors, ambiguous success and exceptions remain unknown without private payloads", async () => {
  for (const status of [200, 400, 404, 406, 409, 429, 500]) {
    const result = await withdrawUnusedPayPingIntent(config, input, async (_url, init) =>
      init?.method === "GET"
        ? Response.json(report)
        : new Response("synthetic-private", { status }),
    );
    assert.deepEqual(result, { confirmed: false, reason: "unknown" });
  }
  assert.deepEqual(
    await withdrawUnusedPayPingIntent(config, input, async () => {
      throw new Error("synthetic-private");
    }),
    { confirmed: false, reason: "unknown" },
  );
});
test("malformed, failed and oversized reports are bounded and never sent to DELETE", async () => {
  for (const response of [
    new Response("bad-json"),
    new Response("private", { status: 401 }),
    new Response("x".repeat(65537)),
    Response.json([]),
  ]) {
    let calls = 0;
    assert.deepEqual(
      await withdrawUnusedPayPingIntent(config, input, async () => {
        calls++;
        return response;
      }),
      { confirmed: false, reason: "unknown" },
    );
    assert.equal(calls, 1);
  }
});
