import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { releaseMigrationNames } from "./db/release-readiness.ts";
import type { Sql } from "../lib/db.ts";

// Import the real route only after isolating its SQL dependency. No DB socket is opened.
test("registered health GET coalesces a bounded loopback burst and redacts failed SQL", async (t) => {
  const names = ["NODE_ENV", "DATABASE_URL"] as const;
  const previous = names.map((key) => process.env[key]);
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = "postgresql://synthetic:local_fixture_only@127.0.0.1:1/shahoo_test";
  const globals = globalThis as typeof globalThis & { __pgSqlPromise__?: Promise<Sql> };
  const oldSql = globals.__pgSqlPromise__;
  t.after(() => {
    names.forEach((key, i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
    if (oldSql === undefined) delete globals.__pgSqlPromise__;
    else globals.__pgSqlPromise__ = oldSql;
  });
  let release!: () => void;
  const pending = new Promise<void>((done) => {
    release = done;
  });
  let fail = false,
    probes = 0,
    arrivals = 0;
  const expected = await releaseMigrationNames();
  const run: Sql["query"] = async <T>(text: string) => {
    assert.match(text, /FROM public\._migrations/);
    probes++;
    await pending;
    if (fail) throw new Error("synthetic-private-database-diagnostic");
    return expected.map((name) => ({ name })) as T[];
  };
  const sql: Sql = Object.assign(<T>() => run<T>("SELECT 1 as alive"), { query: run });
  globals.__pgSqlPromise__ = Promise.resolve(sql);
  const { Route } = await import("../routes/api.health.ts");
  const handlers = Route.options.server?.handlers;
  assert.ok(handlers && typeof handlers === "object" && typeof handlers.GET === "function");
  const GET = handlers.GET;
  let allArrived!: () => void;
  const arrived = new Promise<void>((done) => {
    allArrived = done;
  });
  const count = 10;
  const server = createServer(async (req, res) => {
    arrivals++;
    if (arrivals === count) allArrived();
    try {
      const result = await GET({ request: new Request("http://127.0.0.1" + req.url) } as never);
      assert.ok(result instanceof Response);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(await result.text());
    } catch {
      res.writeHead(500);
      res.end("fixture_failure");
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const warn = t.mock.method(console, "warn", () => {});
  let burst: Promise<Response[]> | undefined;
  try {
    burst = Promise.all(
      Array.from({ length: count }, () => fetch(origin + "/api/health?type=ready")),
    );
    await arrived;
    // Let each accepted request enter its handler, without sleeping or flooding.
    await new Promise<void>((done) => setImmediate(done));
    release();
    const results = await burst;
    assert.ok(results.every((r) => r.status === 200));
    await Promise.all(results.map((r) => r.arrayBuffer()));
    assert.equal(probes, 1);
    fail = true;
    const bad = await fetch(origin + "/api/health?type=ready");
    assert.equal(bad.status, 503);
    assert.equal((await bad.json()).error, "database_unavailable");
    assert.equal(bad.headers.get("cache-control"), "no-store, no-cache, must-revalidate");
    const before = probes;
    const live = await fetch(origin + "/api/health?type=live");
    assert.equal(live.status, 200);
    assert.equal((await live.json()).check, "liveness");
    assert.equal(probes, before);
    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [["[Healthcheck] Database probe unavailable."]],
    );
  } finally {
    release();
    if (burst) await Promise.allSettled([burst]);
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
});
