import assert from "node:assert/strict";
import test from "node:test";
import { createTorobFeedHandler, handleTorobProductFeed } from "./torob-feed.ts";
import { Route } from "../../routes/api.torob.products.ts";

test("Torob route uses the tested service boundary and preserves successful JSON/cache headers", async (t) => {
  const handlers = Route.options.server?.handlers;
  assert.ok(handlers && typeof handlers === "object");
  assert.strictEqual(handlers.GET, handleTorobProductFeed);
  const log = t.mock.method(console, "error", () => {});
  const feed = { count: 0, products: [] };
  const response = await createTorobFeedHandler(async () => feed)();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "public, max-age=600, s-maxage=1800");
  assert.deepEqual(await response.json(), feed);
  assert.equal(log.mock.callCount(), 0);
});

test("Torob failures preserve 503/no-store with a local reference and no rejected payload", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const marker = "synthetic-private-diagnostic";
  for (const rejected of [
    new Error(marker, { cause: new Error(marker) }),
    marker,
    { query: marker, values: [marker] },
    null,
  ]) {
    const response = await createTorobFeedHandler(async () => {
      throw rejected;
    })();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    const body = await response.json();
    assert.equal(body.error, "feed_unavailable");
    assert.match(
      body.correlationId,
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    assert.deepEqual(log.mock.calls.at(-1)?.arguments, [
      `[torob-feed:${body.correlationId}] feed generation failed`,
    ]);
    assert.ok(!JSON.stringify(body).includes(marker));
  }
  assert.equal(log.mock.callCount(), 4);
});
