import assert from "node:assert/strict";
import test from "node:test";
import { runCatalogMutation } from "./mutation.ts";

test("catalog technical failures log only a local reference, never rejected payloads", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const marker = "synthetic-private-diagnostic";
  for (const rejected of [
    new Error(marker, { cause: new Error(marker) }),
    marker,
    { sql: marker, parameters: [marker] },
    undefined,
  ]) {
    const result = await runCatalogMutation(async () => {
      throw rejected;
    });
    assert.equal(result.ok, false);
    if (result.ok) assert.fail("technical rejection must fail closed");
    const reference = /کد پیگیری: ([a-f0-9]{8})$/.exec(result.message)?.[1];
    assert.ok(reference);
    assert.deepEqual(log.mock.calls.at(-1)?.arguments, [
      `[admin.catalog:${reference}] mutation failed`,
    ]);
    assert.ok(!JSON.stringify(result).includes(marker));
  }
  assert.equal(log.mock.callCount(), 4);
});

test("catalog boundary preserves successful and expected domain failures without technical logging", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  for (const value of [
    { ok: true as const, message: "ذخیره شد" },
    { ok: false as const, message: "دسترسی ندارید" },
  ]) {
    assert.strictEqual(await runCatalogMutation(async () => value), value);
  }
  assert.equal(log.mock.callCount(), 0);
});
