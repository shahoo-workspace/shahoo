import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { attachIdlePgPoolErrorHandler } from "./postgres-pool-errors.ts";

test("idle PostgreSQL client errors are consumed and logged without raw error text", () => {
  const pool = new EventEmitter();
  const records: unknown[][] = [];
  attachIdlePgPoolErrorHandler(pool, {
    error: (...args: unknown[]) => records.push(args),
  } as unknown as Pick<Console, "error">);

  const error = Object.assign(new Error("password=do-not-log host=private.example"), {
    code: "ECONNRESET",
  });
  assert.doesNotThrow(() => pool.emit("error", error));
  assert.deepEqual(records, [
    ["[db] idle PostgreSQL client error", { name: "Error", code: "ECONNRESET" }],
  ]);
  assert.doesNotMatch(JSON.stringify(records), /do-not-log|private\.example/);
});

test("malformed pool errors produce bounded diagnostic metadata", () => {
  const pool = new EventEmitter();
  const records: unknown[][] = [];
  attachIdlePgPoolErrorHandler(pool, {
    error: (...args: unknown[]) => records.push(args),
  } as unknown as Pick<Console, "error">);

  assert.doesNotThrow(() => pool.emit("error", { name: "bad name", code: "private host" }));
  assert.deepEqual(records, [["[db] idle PostgreSQL client error", { name: "UnknownError" }]]);
});

test("an idle-client listener does not swallow query failures", async () => {
  const pool = Object.assign(new EventEmitter(), {
    async query() {
      throw new Error("query failed");
    },
  });
  attachIdlePgPoolErrorHandler(pool);

  await assert.rejects(pool.query(), /query failed/);
});
