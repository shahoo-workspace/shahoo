/** Preview-only synthetic WAF canary. No HTTP, credentials or provider mutations here. */
import assert from "node:assert/strict";

export const CANARY = "issue35-verification-v1";
export function canaryRule(deployment, action = "log") {
  assert.ok(
    deployment?.project?.id === "prj_xG91Dq0QOMB5m4lUir3v9aiJpMC9" &&
      deployment.state === "READY" &&
      deployment.target === null,
    "Preview admission refused",
  );
  assert.match(
    deployment.meta?.githubCommitRef ?? "",
    /^codex\/[a-z0-9-]+$/,
    "Preview branch refused",
  );
  assert.match(
    deployment.url ?? "",
    /^shahoo-[a-z0-9]+-shahoo\.vercel\.app$/,
    "Preview host refused",
  );
  assert.ok(["log", "deny"].includes(action), "Canary action refused");
  return {
    name: "SHAHOO synthetic Preview WAF canary",
    active: true,
    conditionGroup: [
      {
        conditions: [
          { type: "environment", op: "eq", value: "preview" },
          { type: "host", op: "eq", value: deployment.url },
          { type: "path", op: "eq", value: "/api/health" },
          { type: "method", op: "eq", value: "GET" },
          { type: "query", key: "shahoo_edge_probe", op: "eq", value: CANARY },
        ],
      },
    ],
    action: { mitigate: { action } },
  };
}
export function verifyCanary(rule, deployment, action) {
  const expected = canaryRule(deployment, action);
  assert.ok(typeof rule?.id === "string" && rule.id.startsWith("rule_"), "Rule ID missing");
  assert.equal(rule.valid, true, "Provider did not validate rule");
  assert.equal(rule.name, expected.name);
  assert.equal(rule.active, true);
  assert.deepEqual(rule.conditionGroup, expected.conditionGroup, "Canary match scope drifted");
  assert.deepEqual(rule.action, expected.action, "Canary action drifted");
  return { id: rule.id, hostname: deployment.url, action, scope: "synthetic Preview GET only" };
}
