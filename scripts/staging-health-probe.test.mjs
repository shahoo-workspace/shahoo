import assert from "node:assert/strict";
import test from "node:test";
import { makePlan, sanitizeSample, summarize } from "./staging-health-probe.mjs";
const now = Date.UTC(2026, 11, 4),
  blob = "a".repeat(40);
function admission() {
  return {
    verifiedAt: new Date(now).toISOString(),
    mainSha: "b".repeat(40),
    deployment: {
      id: "dpl_test",
      hostname: "shahoo-test-shahoo.vercel.app",
      projectId: "prj_xG91Dq0QOMB5m4lUir3v9aiJpMC9",
      target: null,
      state: "READY",
      branch: "codex/test",
      sha: "c".repeat(40),
      aliases: ["shahoo-git-codex-test-shahoo.vercel.app"],
    },
    stage: {
      projectId: "morning-voice-81212343",
      branchId: "br-young-heart-b96c797x",
      branchName: "staging",
      endpointId: "ep-blue-sunset-b9z17mpp",
      disabled: false,
    },
    guard: {
      deploymentId: "dpl_test",
      markerObserved: true,
      endpointId: "ep-blue-sunset-b9z17mpp",
      database: "shahoo",
    },
    parity: [
      "src/routes/api.health.ts",
      "src/server/health.ts",
      "src/lib/db.ts",
      "package.json",
      "package-lock.json",
    ].map((path) => ({ path, hostedBlob: blob, mainBlob: blob })),
  };
}
const options = { now, env: {} };
function response(check = "readiness") {
  return {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    text: JSON.stringify({
      status: "ok",
      check,
      ...(check === "readiness" ? { db: "connected" } : {}),
    }),
  };
}
test("admitted plan has only fixed same-origin GET health requests and hard budgets", () => {
  const plan = makePlan(admission(), options);
  assert.equal(plan.count, 16);
  assert.equal(plan.concurrency, 2);
  assert.equal(plan.maxElapsedMs, 60000);
  assert.equal(plan.requests.filter((r) => r.check === "liveness").length, 2);
  assert.ok(
    plan.requests.every(
      (r) =>
        r.method === "GET" &&
        new URL(r.url).hostname === plan.admission.deployment.hostname &&
        new URL(r.url).pathname === "/api/health",
    ),
  );
  for (const patch of [{ count: 21 }, { count: 1 }, { concurrency: 3 }, { concurrency: 0 }])
    assert.throws(() => makePlan(admission(), { ...options, ...patch }), /budget_refused/);
});
test("Production, DB-bearing local process, unknown/stale/secret-bearing admission and source drift fail closed", () => {
  for (const env of [
    { NODE_ENV: "production" },
    { DATABASE_URL: "synthetic-only" },
    { NEON_DATABASE_URL: "synthetic-only" },
  ])
    assert.throws(() => makePlan(admission(), { now, env }), /environment_refused/);
  for (const mutate of [
    (a) => {
      a.deployment.target = "production";
    },
    (a) => {
      a.deployment.branch = "main";
    },
    (a) => {
      a.deployment.aliases = ["shahoo.vercel.app"];
    },
    (a) => {
      a.deployment.hostname += "?_vercel_share=synthetic";
    },
    (a) => {
      a.deployment.projectId = "other";
    },
    (a) => {
      a.stage.branchId = "other";
    },
    (a) => {
      a.stage.disabled = true;
    },
    (a) => {
      a.guard.markerObserved = false;
    },
    (a) => {
      a.guard.deploymentId = "other";
    },
    (a) => {
      a.parity[0].mainBlob = "d".repeat(40);
    },
    (a) => {
      a.verifiedAt = new Date(now - 600001).toISOString();
    },
    (a) => {
      a.verifiedAt = new Date(now + 1).toISOString();
    },
    (a) => {
      a.token = "synthetic-private";
    },
  ]) {
    const a = admission();
    mutate(a);
    assert.throws(() => makePlan(a, options));
  }
});
test("sanitization keeps status/timing/booleans only and never private body/header material", () => {
  assert.equal(sanitizeSample(1, response(), 10).ok, true);
  assert.equal(sanitizeSample(0, response("liveness"), 10).ok, true);
  for (const r of [
    { ...response(), status: 403, text: "synthetic-private-token" },
    { ...response(), text: "broken-synthetic-private" },
    { ...response(), text: "x".repeat(4097) },
    { ...response(), headers: {} },
    response("wrong"),
    { ...response(), status: 503 },
  ]) {
    const sample = sanitizeSample(
      1,
      { ...r, headers: { ...r.headers, "set-cookie": "synthetic-private-cookie" } },
      20,
    );
    assert.equal(sample.ok, false);
    assert.equal(JSON.stringify(sample).includes("synthetic-private"), false);
  }
});
test("report refuses modified plans/duplicate or invented samples; aborted profiles never pass", () => {
  const plan = makePlan(admission(), options),
    samples = plan.requests.map((r) => sanitizeSample(r.index, response(r.check), r.index + 1));
  const report = summarize(plan, samples);
  assert.equal(report.passed, true);
  assert.equal(report.durationMs.p95, 16);
  assert.equal(report.observed, 16);
  assert.equal(summarize(plan, samples.slice(0, 1)).passed, false);
  assert.throws(() => summarize(plan, [...samples.slice(0, 1), samples[0]]), /samples_invalid/);
  assert.throws(() => summarize({ ...plan, concurrency: 3 }, samples));
  const changed = structuredClone(plan);
  changed.requests[0].method = "POST";
  assert.throws(() => summarize(changed, samples), /plan_modified/);
  const invented = structuredClone(samples);
  invented[0].status = 403;
  assert.throws(() => summarize(plan, invented), /sample_invalid/);
  const privateData = structuredClone(samples);
  privateData[0].body = "synthetic-private";
  assert.throws(() => summarize(plan, privateData), /sample_invalid/);
});
