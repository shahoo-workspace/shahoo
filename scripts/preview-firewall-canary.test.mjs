import assert from "node:assert/strict";
import test from "node:test";
import { canaryRule, verifyCanary, CANARY } from "./preview-firewall-canary.mjs";
const preview = {
  project: { id: "prj_xG91Dq0QOMB5m4lUir3v9aiJpMC9" },
  state: "READY",
  target: null,
  url: "shahoo-fixture-shahoo.vercel.app",
  meta: { githubCommitRef: "codex/fixture" },
};
test("canary has one AND group requiring Preview, exact host/method/path and public synthetic query", () => {
  const rule = canaryRule(preview);
  assert.equal(rule.conditionGroup.length, 1);
  const conditions = rule.conditionGroup[0].conditions;
  assert.equal(conditions.length, 5);
  assert.deepEqual(conditions.at(-1), {
    type: "query",
    key: "shahoo_edge_probe",
    op: "eq",
    value: CANARY,
  });
  assert.equal(rule.action.mitigate.action, "log");
  assert.equal(
    verifyCanary({ ...rule, id: "rule_fixture", valid: true }, preview, "log").action,
    "log",
  );
  // Provider JSON changes property order; scope validation must compare structure.
  const reordered = structuredClone(rule);
  reordered.conditionGroup[0].conditions = reordered.conditionGroup[0].conditions.map((c) =>
    Object.fromEntries(Object.entries(c).reverse()),
  );
  assert.equal(
    verifyCanary({ ...reordered, id: "rule_fixture", valid: true }, preview, "log").action,
    "log",
  );
});
test("Production, main, public aliases, wrong project and bypass/challenge actions are refused", () => {
  for (const patch of [
    { target: "production" },
    { state: "BUILDING" },
    { meta: { githubCommitRef: "main" } },
    { url: "shahoo.vercel.app" },
    { url: "shahoo-fixture-shahoo.vercel.app.evil.invalid" },
    { project: { id: "other" } },
  ])
    assert.throws(() => canaryRule({ ...preview, ...patch }));
  for (const action of ["bypass", "challenge", "rate_limit"])
    assert.throws(() => canaryRule(preview, action));
});
test("readback refuses missing query, broadened OR groups, negation, action drift and invalid provider result", () => {
  const make = () => ({ ...canaryRule(preview, "deny"), id: "rule_fixture", valid: true });
  for (const mutate of [
    (r) => r.conditionGroup[0].conditions.pop(),
    (r) => r.conditionGroup.push({ conditions: [] }),
    (r) => {
      r.conditionGroup[0].conditions[0].neg = true;
    },
    (r) => {
      r.conditionGroup[0].conditions[1].op = "sub";
    },
    (r) => {
      r.action.mitigate.action = "bypass";
    },
    (r) => {
      r.valid = false;
    },
    (r) => {
      r.active = false;
    },
  ]) {
    const rule = make();
    mutate(rule);
    assert.throws(() => verifyCanary(rule, preview, "deny"));
  }
  assert.equal(verifyCanary(make(), preview, "deny").action, "deny");
});
