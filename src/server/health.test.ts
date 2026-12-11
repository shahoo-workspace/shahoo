import assert from "node:assert/strict";
import test from "node:test";
import { createHealthHandler, READINESS_WAIT_MS, READINESS_FAILURE_BACKOFF_MS } from "./health.ts";

const input = (query = "") => ({ request: new Request("http://127.0.0.1/api/health" + query) });
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("liveness never starts a DB operation; readiness defaults and headers remain compatible", async () => {
  let probes = 0;
  const handler = createHealthHandler(async () => {
    probes++;
  });
  const live = await handler(input("?type=live"));
  assert.equal(live.status, 200);
  assert.equal((await live.json()).check, "liveness");
  assert.equal(probes, 0);
  for (const query of ["", "?type=ready", "?type=unknown"]) {
    const result = await handler(input(query));
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(await result.json()).sort(), [
      "check",
      "db",
      "status",
      "timestamp",
      "uptimeSeconds",
    ]);
    assert.equal(result.headers.get("cache-control"), "no-store, no-cache, must-revalidate");
    assert.match(result.headers.get("content-type")!, /application\/json/);
  }
  assert.equal(probes, 3); // No persistent healthy cache.
});

test("one hundred simultaneous readiness callers share one underlying probe", async () => {
  const operation = deferred();
  let probes = 0;
  const handler = createHealthHandler(() => {
    probes++;
    return operation.promise;
  });
  const callers = Array.from({ length: 100 }, () => handler(input("?type=ready")));
  await flush();
  assert.equal(probes, 1);
  operation.resolve();
  const responses = await Promise.all(callers);
  assert.ok(responses.every((r) => r.status === 200));
  assert.equal(probes, 1);
  await handler(input());
  assert.equal(probes, 2);
});

test("timeout fails closed, keeps the running slot, and discards late success before a fresh retry", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_800_000_000_000 });
  const warn = t.mock.method(console, "warn", () => {});
  const operation = deferred();
  let probes = 0;
  const handler = createHealthHandler(() => {
    probes++;
    return probes === 1 ? operation.promise : Promise.resolve();
  });
  const first = handler(input());
  await flush();
  t.mock.timers.tick(READINESS_WAIT_MS);
  assert.equal((await first).status, 503);
  t.mock.timers.tick(10 * READINESS_FAILURE_BACKOFF_MS);
  const again = await Promise.all(Array.from({ length: 50 }, () => handler(input())));
  assert.ok(again.every((r) => r.status === 503));
  assert.equal(probes, 1);
  assert.equal(warn.mock.calls.length, 1);
  operation.resolve();
  await flush();
  assert.equal((await handler(input())).status, 200);
  assert.equal(probes, 2);
});

test("errors, synchronous throws and late rejections never disclose diagnostics or create retry storms", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_800_000_000_000 });
  const warn = t.mock.method(console, "warn", () => {});
  let probes = 0;
  const handler = createHealthHandler(() => {
    probes++;
    throw new Error("synthetic-private-diagnostic");
  });
  const result = await handler(input());
  assert.equal(result.status, 503);
  const body = await result.text();
  assert.ok(!body.includes("synthetic-private-diagnostic"));
  assert.equal(JSON.parse(body).error, "database_unavailable");
  assert.equal(result.headers.get("cache-control"), "no-store, no-cache, must-revalidate");
  for (let i = 0; i < 20; i++) assert.equal((await handler(input())).status, 503);
  assert.equal(probes, 1);
  t.mock.timers.tick(READINESS_FAILURE_BACKOFF_MS);
  assert.equal((await handler(input())).status, 503);
  assert.equal(probes, 2);
  assert.ok(
    warn.mock.calls.every(
      (call) =>
        call.arguments.length === 1 &&
        call.arguments[0] === "[Healthcheck] Database probe unavailable.",
    ),
  );
  const late = deferred();
  const lateHandler = createHealthHandler(() => late.promise);
  const timed = lateHandler(input());
  await flush();
  t.mock.timers.tick(READINESS_WAIT_MS);
  assert.equal((await timed).status, 503);
  const logged = warn.mock.calls.length;
  late.reject(new Error("synthetic-late-private-diagnostic"));
  await flush();
  assert.equal(warn.mock.calls.length, logged);
  assert.equal((await handler(input("?type=live"))).status, 200);
});

test("a delayed event loop cannot turn a settled-after-deadline probe into a healthy response", async (t) => {
  const start = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: start });
  t.mock.method(console, "warn", () => {});
  const operation = deferred();
  const handler = createHealthHandler(() => operation.promise);
  const pending = handler(input());
  await flush();
  t.mock.timers.setTime(start + READINESS_WAIT_MS); // Advance the clock without delivering timer callbacks.
  operation.resolve();
  assert.equal((await pending).status, 503);
});
