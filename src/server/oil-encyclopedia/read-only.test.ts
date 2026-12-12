import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import type { Pool, PoolClient } from "pg";
import { readOilTransaction } from "./read-only.ts";

function fixture(failOn?: string) {
  const calls: string[] = [];
  const releases: boolean[] = [];
  const client = Object.assign(new EventEmitter(), {
    async query(sql: string) {
      calls.push(sql);
      if (sql === failOn) throw new Error("synthetic private database detail");
      return { rows: [] };
    },
    release(destroy: boolean) {
      releases.push(destroy);
    },
  }) as unknown as PoolClient;
  const pool = {
    async connect() {
      return client;
    },
  } as Pick<Pool, "connect">;
  return { client, pool, calls, releases };
}

test("committed read returns its result and releases one reusable connection", async () => {
  const f = fixture();
  assert.deepEqual(
    await readOilTransaction(f.pool, async (client) => {
      await client.query("SELECT synthetic");
      return ["approved fixture"];
    }),
    ["approved fixture"],
  );
  assert.deepEqual(f.calls, [
    "BEGIN READ ONLY",
    "SET LOCAL statement_timeout = '5000ms'",
    "SELECT synthetic",
    "COMMIT",
  ]);
  assert.deepEqual(f.releases, [false]);
});

for (const sql of [
  "BEGIN READ ONLY",
  "SET LOCAL statement_timeout = '5000ms'",
  "SELECT synthetic",
  "COMMIT",
]) {
  test(`failure at ${sql} destroys rather than reuses a possibly dirty connection`, async () => {
    const f = fixture(sql);
    await assert.rejects(
      readOilTransaction(f.pool, async (client) => {
        await client.query("SELECT synthetic");
        return "partial result must not escape";
      }),
      { message: "The configured oil knowledge source is unavailable." },
    );
    assert.deepEqual(f.releases, [true]);
    assert.ok(!f.calls.includes("ROLLBACK"), "cleanup cannot wait on another stalled query");
    if (sql !== "COMMIT") assert.ok(!f.calls.includes("COMMIT"));
  });
}

test("connection acquisition error is redacted without releasing an unacquired client", async () => {
  const pool = {
    async connect() {
      throw new Error("synthetic private URL");
    },
  } as unknown as Pick<Pool, "connect">;
  await assert.rejects(
    readOilTransaction(pool, async () => "unreachable"),
    {
      message: "The configured oil knowledge source is unavailable.",
    },
  );
});

test("wall deadline destroys once and never commits a late callback result", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture();
  let finish!: (value: string) => void;
  const result = readOilTransaction(
    f.pool,
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(10_001);
  await assert.rejects(result, { message: "The configured oil knowledge source is unavailable." });
  finish("too late");
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(f.releases, [true]);
  assert.deepEqual(f.calls, ["BEGIN READ ONLY", "SET LOCAL statement_timeout = '5000ms'"]);
});

test("wall deadline also bounds a stalled BEGIN before the callback starts", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture();
  f.client.query = (() => new Promise(() => {})) as PoolClient["query"];
  let called = false;
  const result = readOilTransaction(f.pool, async () => {
    called = true;
  });
  await Promise.resolve();
  t.mock.timers.tick(10_001);
  await assert.rejects(result, /source is unavailable/);
  assert.equal(called, false);
  assert.deepEqual(f.releases, [true]);
});

test("an active connection error fails closed without an unhandled emitter error", async () => {
  const f = fixture();
  const result = readOilTransaction(f.pool, () => new Promise(() => {}));
  await Promise.resolve();
  f.client.emit("error", new Error("synthetic private transport detail"));
  await assert.rejects(result, { message: "The configured oil knowledge source is unavailable." });
  assert.deepEqual(f.releases, [true]);
  assert.equal(f.client.listenerCount("error"), 0);
});
