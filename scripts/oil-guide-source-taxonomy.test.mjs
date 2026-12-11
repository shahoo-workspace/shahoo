import assert from "node:assert/strict";
import test from "node:test";
import {
  oilGuideTaxonomy as source,
  selectOilGuideTopics,
} from "../src/lib/oil-guide-taxonomy.mjs";

test("v3.2 taxonomy retains five categories, all 38 applications and 59 source problems", () => {
  assert.equal(source.source.version, "3.2");
  assert.equal(
    source.source.packageSha256,
    "02fc3d958713fae76e69bc16b5549394cb7fd6cdb61fddc67ebaaf4bd9634d84",
  );
  assert.equal(source.categories.length, 5);
  assert.equal(source.concerns.length, 38);
  assert.equal(source.problems.length, 59);
  assert.equal(new Set(source.concerns.map((c) => c.sourceId)).size, 38);
  assert.equal(new Set(source.problems.map((p) => p.id)).size, 59);
  assert.deepEqual(
    source.categories.map((c) => source.concerns.filter((a) => a.categoryId === c.id).length),
    [6, 8, 13, 6, 5],
  );
  assert.deepEqual(
    source.categories.map((c) => source.problems.filter((p) => p.categoryId === c.id).length),
    [13, 13, 17, 8, 8],
  );
  for (const p of source.problems)
    assert.ok(p.applicationIds.every((id) => source.concerns.some((c) => c.sourceId === id)));
});

test("source cross-category relationships do not silently move a problem to another customer category", () => {
  const roots = selectOilGuideTopics(["cat-hair-roots-scalp"]);
  const nearRoot = roots.problems.find((p) => p.id === "PB-SC-13");
  assert.deepEqual(nearRoot.applicationIds, ["HS-04", "HS-03"]);
  assert.ok(!roots.concerns.some((c) => c.sourceId.startsWith("HS-")));
  assert.ok(roots.problems.some((p) => p.id === "PB-SC-09" && p.medicalContext));
  assert.ok(
    selectOilGuideTopics(["cat-massage"]).problems.every((p) => p.categoryId === "cat-massage"),
  );
});

test("changing categories prunes unrelated topics, deduplicates area context and refuses unknown selections", () => {
  const both = selectOilGuideTopics(
    ["cat-hair-shaft", "cat-hair-roots-scalp"],
    ["concern-hs-01", "concern-sc-03", "unknown"],
  );
  assert.deepEqual(both.areaSlugs, ["hair"]);
  assert.deepEqual(both.selectedConcernIds, ["concern-hs-01", "concern-sc-03"]);
  const changed = selectOilGuideTopics(["cat-skin"], both.selectedConcernIds);
  assert.deepEqual(changed.selectedConcernIds, []);
  assert.equal(changed.problems.length, 17);
  assert.deepEqual(
    selectOilGuideTopics(["cat-skin"], [], ["PB-HS-01", "PB-SK-05", "unknown", "PB-SK-05"])
      .selectedProblemIds,
    ["PB-SK-05"],
  );
  assert.deepEqual(selectOilGuideTopics(["invented"]).categories, []);
  const serialized = JSON.stringify(source);
  for (const field of [
    "oil_id",
    "protocol_id",
    "guide_score",
    "customer_display_allowed",
    "final_signed_by",
  ])
    assert.ok(!serialized.includes('"' + field + '"'));
});
