import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { opsWebhookConfig, sendOpsAlert, type OpsAlertPayload } from "./ops-webhook.ts";
const env = {
  NODE_ENV: "production",
  SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "1",
  SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://ops.example.test/receive",
  SHAHOO_OPS_ALERT_WEBHOOK_KEY: "synthetic-ops-alert-key-only-for-tests",
};
const payload: OpsAlertPayload = {
  version: 1,
  event: "payment.reconciliation",
  id: "pay-recon:new:patt-test",
  stage: "new",
  attemptId: "patt-test",
  occurredAt: "2026-12-04T00:00:00.000Z",
};
test("ops transport is default-off and malformed explicit configuration fails before delivery", () => {
  assert.equal(opsWebhookConfig({}), null);
  assert.equal(opsWebhookConfig({ ...env, SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "0" }), null);
  for (const patch of [
    { SHAHOO_OPS_ALERT_WEBHOOK_ENABLED: "true" },
    { SHAHOO_OPS_ALERT_WEBHOOK_KEY: "short" },
    { SHAHOO_OPS_ALERT_WEBHOOK_URL: "http://ops.example.test/receive" },
    { SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://user:pass@ops.example.test/receive" },
    { SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://ops.example.test/receive?credential=synthetic" },
    { SHAHOO_OPS_ALERT_WEBHOOK_URL: "https://ops.example.test/receive#fragment" },
  ]) {
    assert.throws(() => opsWebhookConfig({ ...env, ...patch }), {
      name: "OpsAlertConfigurationError",
    });
  }
  assert.throws(() =>
    opsWebhookConfig({
      ...env,
      NODE_ENV: "production",
      SHAHOO_OPS_ALERT_TEST_LOCAL: "1",
      SHAHOO_OPS_ALERT_WEBHOOK_URL: "http://127.0.0.1:12345/receive",
    }),
  );
  assert.ok(
    opsWebhookConfig({
      ...env,
      NODE_ENV: "test",
      SHAHOO_OPS_ALERT_TEST_LOCAL: "1",
      SHAHOO_OPS_ALERT_WEBHOOK_URL: "http://127.0.0.1:12345/receive",
    }),
  );
});
test("request signs the exact stable body and timestamp; only204 is acknowledgement", async () => {
  const config = opsWebhookConfig(env)!;
  for (const status of [200, 202, 204, 301, 401, 429, 500]) {
    const result = await sendOpsAlert(
      config,
      payload,
      async (url, init) => {
        assert.equal(url, env.SHAHOO_OPS_ALERT_WEBHOOK_URL);
        assert.equal(init?.method, "POST");
        assert.equal(init?.redirect, "error");
        assert.ok(init?.signal);
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("x-shahoo-event-id"), payload.id);
        assert.equal(headers.get("x-shahoo-timestamp"), "1234");
        assert.equal(
          headers.get("x-shahoo-signature"),
          `v1=${createHmac("sha256", config.key)
            .update(`1234.${String(init?.body)}`)
            .digest("hex")}`,
        );
        assert.deepEqual(JSON.parse(String(init?.body)), payload);
        return new Response(null, { status });
      },
      1234000,
    );
    assert.equal(result, status === 204 ? "acknowledged" : "http_unconfirmed");
  }
  assert.equal(
    await sendOpsAlert(config, payload, async () => {
      throw new Error("synthetic-private-exception");
    }),
    "transport_unknown",
  );
});
