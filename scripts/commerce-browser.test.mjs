import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { commerceLabEnv, labRequestAllowed, browserFailureSummary } from "./commerce.browser.mjs";

test("commerce lab strips inherited database/provider/cloud and agent settings", () => {
  const env = commerceLabEnv({
    PATH: "synthetic-path",
    DATABASE_URL: "never-copy",
    PAYPING_API_KEY: "never-copy",
    SMS_API_KEY: "never-copy",
    AWS_SECRET_ACCESS_KEY: "never-copy",
    OIL_ENCYCLOPEDIA_DATABASE_URL: "never-copy",
    NODE_OPTIONS: "never-copy",
    GITHUB_ACTIONS: "true",
    PAYMENT_LIVE: "1",
    ECHO_OTP: "1",
  });
  assert.equal(env.PATH, "synthetic-path");
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.ECHO_OTP, "0");
  assert.equal(env.SMS_MODE, "disabled");
  assert.equal(env.SEED_DEMO, "0");
  assert.ok(!Object.values(env).includes("never-copy"));
  for (const key of [
    "DATABASE_URL",
    "PAYMENT_LIVE",
    "PAYPING_API_KEY",
    "GITHUB_ACTIONS",
    "NODE_OPTIONS",
  ])
    assert.equal(env[key], undefined);
  assert.throws(() => commerceLabEnv({ NODE_ENV: "production" }), /refuses Production/);
});

test("HTTP and WebSocket guards accept only the owned loopback server", () => {
  const origin = "http://127.0.0.1:43210";
  assert.equal(labRequestAllowed(origin + "/checkout", origin), true);
  assert.equal(labRequestAllowed("ws://127.0.0.1:43210/", origin, true), true);
  for (const target of [
    "https://example.invalid/",
    "file:///synthetic",
    "data:text/plain,fixture",
    "http://127.0.0.1:43211/",
    "http://localhost:43210/",
    "http://synthetic:fixture@127.0.0.1:43210/",
    "ws://127.0.0.1:43210/",
  ])
    assert.equal(labRequestAllowed(target, origin), false);
  assert.equal(labRequestAllowed(origin + "/", undefined), false);
  assert.equal(labRequestAllowed("wss://external.invalid/", origin, true), false);
});

test("CLI refuses hosted URL arguments before starting an application or database", () => {
  const script = fileURLToPath(new URL("./commerce.browser.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "https://synthetic.invalid/"], {
    env: {},
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No hosted URL/);
  assert.equal(result.stdout, "");
});

test("CLI refuses a Production parent rather than sanitizing it into a test", () => {
  const script = fileURLToPath(new URL("./commerce.browser.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    env: { NODE_ENV: "production" },
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /refuses Production/);
  assert.equal(result.stdout, "");
});

test("Oil Guide browser CLI shares Production refusal and rejects arbitrary URL arguments", () => {
  const script = fileURLToPath(new URL("./oil-guide-mobile.browser.mjs", import.meta.url));
  for (const [args, env, message] of [
    [[], { NODE_ENV: "production" }, /refuses Production/],
    [["https://example.invalid/"], {}, /No hosted URL or arbitrary argument/],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], {
      env,
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
  }
});

test("browser failure metadata never repeats private messages or URL queries", () => {
  const report = browserFailureSummary(
    "Hydration failed in OrderView: private-fixture-value",
    "at http://127.0.0.1:3000/src/components/site/order-view.tsx?private-fixture-value:42:3",
  );
  assert.equal(report.kind, "hydration");
  assert.deepEqual(report.frames, [{ file: "components/site/order-view.tsx", line: 42 }]);
  assert.deepEqual(report.components, ["OrderView"]);
  assert.ok(!JSON.stringify(report).includes("private-fixture-value"));
});
