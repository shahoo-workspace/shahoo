import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyRequest,
  DEFAULT_BUDGETS,
  isInternalAddress,
  NETWORK_MULTIPLIER,
  readTrafficConfig,
  TrafficBudget,
  trafficClientIp,
} from "./traffic-budget.ts";

test("classifies public traffic and exempts callbacks, health and build assets", () => {
  assert.equal(classifyRequest("GET", "/oil-guide/search"), "search");
  assert.equal(classifyRequest("GET", "/media/file/abc"), "media");
  assert.equal(classifyRequest("POST", "/_serverFn/xyz"), "api");
  assert.equal(classifyRequest("GET", "/product/12"), "page");
  assert.equal(classifyRequest("POST", "/api/payment/payping/callback"), null);
  assert.equal(classifyRequest("GET", "/api/payment/gateway/zibal/callback"), null);
  assert.equal(classifyRequest("GET", "/api/health"), null);
  assert.equal(classifyRequest("GET", "/assets/index.abcdef12.js"), null);
  assert.equal(classifyRequest("HEAD", "/"), null);
});

test("burst then refill per IP, with Retry-After seconds", () => {
  const budget = new TrafficBudget({ ...DEFAULT_BUDGETS, search: { burst: 3, perMinute: 6 } });
  const t = 1_000_000;
  for (let i = 0; i < 3; i += 1) assert.equal(budget.take("search", "5.5.5.5", t), 0);
  assert.equal(budget.take("search", "5.5.5.5", t), 10); // one token per 10 s
  assert.equal(budget.take("search", "5.5.5.6", t), 0, "other IP has its own bucket");
  assert.equal(budget.take("page", "5.5.5.5", t), 0, "other class has its own bucket");
  assert.equal(budget.take("search", "5.5.5.5", t + 10_000), 0);
  assert.notEqual(budget.take("search", "5.5.5.5", t + 10_000), 0);
});

test("a network shares a larger budget across rotating addresses", () => {
  const budget = new TrafficBudget({ ...DEFAULT_BUDGETS, search: { burst: 1, perMinute: 1 } });
  const t = 5_000;
  for (let i = 1; i <= NETWORK_MULTIPLIER; i += 1)
    assert.equal(budget.take("search", `9.9.9.${i}`, t), 0);
  assert.ok(budget.take("search", "9.9.9.200", t) > 0, "same /24 is exhausted");
  assert.equal(budget.take("search", "9.9.10.1", t), 0, "neighbouring /24 is not");
});

test("rejected requests do not spend tokens and memory stays bounded", () => {
  const budget = new TrafficBudget({ ...DEFAULT_BUDGETS, page: { burst: 1, perMinute: 60 } }, 10);
  assert.equal(budget.take("page", "7.7.7.7", 0), 0);
  for (let i = 0; i < 5; i += 1) assert.ok(budget.take("page", "7.7.7.7", 0) > 0);
  assert.equal(
    budget.take("page", "7.7.7.7", 1_000),
    0,
    "refilled after 1 s despite rejected retries",
  );
  for (let i = 0; i < 50; i += 1) budget.take("page", `8.${i}.0.1`, 2_000);
  assert.ok(budget.size <= 10);
});

test("internal peers and unknown addresses are never limited", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.5",
    "192.168.1.1",
    "100.64.0.1",
    "::1",
    "fd00::1",
    "fe80::1",
  ]) {
    assert.equal(isInternalAddress(ip), true, ip);
  }
  assert.equal(isInternalAddress("8.8.8.8"), false);
  assert.equal(isInternalAddress("2001:4860::8888"), false);
  const trust = { SHAHOO_TRUST_PROXY: "1" } as NodeJS.ProcessEnv;
  assert.equal(
    trafficClientIp({ forwardedFor: "8.8.8.8", socketAddress: "172.18.0.3" }, trust),
    "8.8.8.8",
  );
  assert.equal(trafficClientIp({ forwardedFor: null, socketAddress: "172.18.0.3" }, trust), null);
  assert.equal(
    trafficClientIp(
      { forwardedFor: "8.8.8.8", socketAddress: "172.18.0.3" },
      {} as NodeJS.ProcessEnv,
    ),
    null,
  );
  assert.equal(trafficClientIp({ forwardedFor: null, socketAddress: null }, trust), null);
});

test("config: off switch and bounded scale", () => {
  assert.equal(readTrafficConfig({ SHAHOO_RATE_LIMIT: "off" } as NodeJS.ProcessEnv).enabled, false);
  assert.equal(readTrafficConfig({} as NodeJS.ProcessEnv).enabled, true);
  assert.equal(
    readTrafficConfig({ SHAHOO_RATE_LIMIT_SCALE: "2" } as NodeJS.ProcessEnv).budgets.search.burst,
    DEFAULT_BUDGETS.search.burst * 2,
  );
  assert.equal(
    readTrafficConfig({ SHAHOO_RATE_LIMIT_SCALE: "500" } as NodeJS.ProcessEnv).budgets.search.burst,
    DEFAULT_BUDGETS.search.burst,
  );
});
