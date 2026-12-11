#!/usr/bin/env node
/** Two-phase read-only probe: trusted provider admission -> bounded plan -> sanitized report.
 * Network IO is supplied by the existing authenticated Vercel connector, never credentials here. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
export const PROFILE = "shahoo-staging-health-v1";
const PARITY_PATHS = [
  "src/routes/api.health.ts",
  "src/server/health.ts",
  "src/lib/db.ts",
  "package.json",
  "package-lock.json",
];
const SHA = /^[a-f0-9]{40}$/;
function requireThat(value, code) {
  if (!value) {
    const error = new Error(code);
    error.probeCode = code;
    throw error;
  }
}
function exactKeys(value, keys) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => keys.includes(k)) &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
export function makePlan(
  admission,
  { count = 16, concurrency = 2, now = Date.now(), env = process.env } = {},
) {
  requireThat(
    env.NODE_ENV !== "production" && !env.DATABASE_URL && !env.NEON_DATABASE_URL,
    "local_environment_refused",
  );
  requireThat(
    exactKeys(admission, ["verifiedAt", "mainSha", "deployment", "stage", "guard", "parity"]),
    "admission_shape_invalid",
  );
  const age = now - Date.parse(admission.verifiedAt);
  requireThat(
    Number.isFinite(age) && age >= 0 && age <= 600000 && SHA.test(admission.mainSha),
    "admission_expired",
  );
  const d = admission.deployment,
    s = admission.stage,
    g = admission.guard;
  requireThat(
    exactKeys(d, ["id", "hostname", "projectId", "target", "state", "branch", "sha", "aliases"]),
    "deployment_shape_invalid",
  );
  requireThat(
    /^dpl_[A-Za-z0-9]+$/.test(d.id) &&
      d.projectId === "prj_xG91Dq0QOMB5m4lUir3v9aiJpMC9" &&
      d.state === "READY" &&
      (d.target === null || d.target === "preview") &&
      /^codex\/[a-z0-9-]+$/.test(d.branch) &&
      SHA.test(d.sha) &&
      /^shahoo-[a-z0-9]+-shahoo\.vercel\.app$/.test(d.hostname) &&
      Array.isArray(d.aliases) &&
      d.aliases.length > 0 &&
      d.aliases.every((a) => /^shahoo-git-codex-[a-z0-9-]+-shahoo\.vercel\.app$/.test(a)),
    "deployment_refused",
  );
  requireThat(
    exactKeys(s, ["projectId", "branchId", "branchName", "endpointId", "disabled"]),
    "stage_shape_invalid",
  );
  requireThat(
    s.projectId === "morning-voice-81212343" &&
      s.branchId === "br-young-heart-b96c797x" &&
      s.branchName === "staging" &&
      s.endpointId === "ep-blue-sunset-b9z17mpp" &&
      s.disabled === false,
    "stage_binding_refused",
  );
  requireThat(
    exactKeys(g, ["deploymentId", "markerObserved", "endpointId", "database"]) &&
      g.deploymentId === d.id &&
      g.markerObserved === true &&
      g.endpointId === s.endpointId &&
      g.database === "shahoo",
    "guard_unverified",
  );
  requireThat(
    Array.isArray(admission.parity) &&
      admission.parity.length === PARITY_PATHS.length &&
      new Set(admission.parity.map((p) => p.path)).size === PARITY_PATHS.length &&
      admission.parity.every(
        (p) =>
          exactKeys(p, ["path", "hostedBlob", "mainBlob"]) &&
          PARITY_PATHS.includes(p.path) &&
          SHA.test(p.hostedBlob) &&
          p.hostedBlob === p.mainBlob,
      ),
    "source_parity_unverified",
  );
  requireThat(
    Number.isInteger(count) &&
      count >= 2 &&
      count <= 20 &&
      Number.isInteger(concurrency) &&
      concurrency >= 1 &&
      concurrency <= 2,
    "budget_refused",
  );
  return {
    profile: PROFILE,
    admission,
    count,
    concurrency,
    maxElapsedMs: 60000,
    maxBodyBytes: 4096,
    requests: Array.from({ length: count }, (_, index) => ({
      index,
      method: "GET",
      check: index % 8 === 0 ? "liveness" : "readiness",
      url: `https://${d.hostname}/api/health${index % 8 === 0 ? "?type=live" : ""}`,
    })),
  };
}
export function sanitizeSample(index, response, durationMs) {
  requireThat(
    Number.isInteger(index) &&
      index >= 0 &&
      index < 20 &&
      Number.isFinite(durationMs) &&
      durationMs >= 0,
    "sample_invalid",
  );
  const expected = index % 8 === 0 ? "liveness" : "readiness";
  const status = Number.isInteger(response?.status) ? response.status : 0;
  const text = typeof response?.text === "string" ? response.text : "";
  const bytes = Buffer.byteLength(text);
  const headers = response?.headers ?? {};
  const header = (name) => Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  const noStore =
    typeof header("cache-control") === "string" && /\bno-store\b/i.test(header("cache-control"));
  const json =
    typeof header("content-type") === "string" &&
    /^application\/json\b/i.test(header("content-type"));
  let body;
  if (bytes <= 4096 && json) {
    try {
      body = JSON.parse(text);
    } catch {
      /* fixed failure below, no raw body/error */
    }
  }
  const checkMatches = Boolean(
    body?.status === "ok" &&
    body?.check === expected &&
    (expected !== "readiness" || body.db === "connected"),
  );
  return {
    index,
    status,
    durationMs,
    bytes,
    noStore,
    json,
    checkMatches,
    ok: status === 200 && noStore && json && bytes <= 4096 && Boolean(checkMatches),
  };
}
export function summarize(plan, samples) {
  requireThat(
    exactKeys(plan, [
      "profile",
      "admission",
      "count",
      "concurrency",
      "maxElapsedMs",
      "maxBodyBytes",
      "requests",
    ]) && plan.profile === PROFILE,
    "plan_invalid",
  );
  const expected = makePlan(plan.admission, {
    count: plan.count,
    concurrency: plan.concurrency,
    now: Date.parse(plan.admission.verifiedAt),
    env: {},
  });
  requireThat(JSON.stringify(expected) === JSON.stringify(plan), "plan_modified");
  requireThat(
    Array.isArray(samples) &&
      samples.length <= plan.count &&
      new Set(samples.map((s) => s.index)).size === samples.length,
    "samples_invalid",
  );
  for (const s of samples)
    requireThat(
      exactKeys(s, [
        "index",
        "status",
        "durationMs",
        "bytes",
        "noStore",
        "json",
        "checkMatches",
        "ok",
      ]) &&
        Number.isInteger(s.index) &&
        s.index >= 0 &&
        s.index < plan.count &&
        Number.isInteger(s.status) &&
        s.status >= 0 &&
        s.status <= 599 &&
        Number.isFinite(s.durationMs) &&
        s.durationMs >= 0 &&
        Number.isInteger(s.bytes) &&
        s.bytes >= 0 &&
        [s.noStore, s.json, s.checkMatches, s.ok].every((b) => typeof b === "boolean") &&
        s.ok === (s.status === 200 && s.noStore && s.json && s.bytes <= 4096 && s.checkMatches),
      "sample_invalid",
    );
  const timings = samples.map((s) => s.durationMs).sort((a, b) => a - b);
  const percentile = (p) => (timings.length ? timings[Math.ceil(p * timings.length) - 1] : null);
  return {
    profile: PROFILE,
    deploymentId: plan.admission.deployment.id,
    hostedSha: plan.admission.deployment.sha,
    reviewedMainSha: plan.admission.mainSha,
    planned: plan.count,
    observed: samples.length,
    successful: samples.filter((s) => s.ok).length,
    complete: samples.length === plan.count,
    passed: samples.length === plan.count && samples.every((s) => s.ok),
    statusCounts: samples.reduce(
      (counts, s) => ({ ...counts, [s.status]: (counts[s.status] ?? 0) + 1 }),
      {},
    ),
    durationMs: { p50: percentile(0.5), p95: percentile(0.95), max: timings.at(-1) ?? null },
    scope:
      "Read-only health concurrency smoke. Connector/auth overhead included; not capacity, WAF, abuse, DDoS, whole-release or Production evidence.",
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [mode, path, ...extra] = process.argv.slice(2);
    requireThat(
      extra.length === 0 && path && ["plan", "report"].includes(mode),
      "probe_usage_invalid",
    );
    const input = JSON.parse(await readFile(path, "utf8"));
    const output = mode === "plan" ? makePlan(input) : summarize(input.plan, input.samples);
    console.log(JSON.stringify(output));
    if (mode === "report" && !output.passed) process.exitCode = 1;
  } catch (error) {
    console.error(error?.probeCode ?? "probe_input_invalid");
    process.exitCode = 1;
  }
}
