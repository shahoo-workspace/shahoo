import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  MAX_CARD_BYTES,
  computeBrandWarnings,
  parseBrandCheckArgs,
  siteDeclaresOgTypeGame,
} from "./brand-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/brand-check.mjs");

function workspace({ site, card, banner } = {}) {
  const root = mkdtempSync(join(tmpdir(), "shahoo-brand-check-"));
  mkdirSync(join(root, "public"), { recursive: true });
  mkdirSync(join(root, "src/lib/og"), { recursive: true });
  if (site !== undefined) writeFileSync(join(root, "src/lib/og/site.json"), JSON.stringify(site));
  if (card !== undefined) writeFileSync(join(root, "public/og.jpg"), Buffer.alloc(card, 1));
  if (banner !== undefined)
    writeFileSync(join(root, "public/x-banner.jpg"), Buffer.alloc(banner, 1));
  return root;
}

test("plain utility without a custom card receives an informational note", () => {
  const warnings = computeBrandWarnings({ hasCanvas: false, workspaceRoot: workspace() });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^BRAND NOTE:/);
});

test("custom share card with explicit site metadata passes", () => {
  const root = workspace({ site: { card: "custom" }, card: 200 * 1024 });
  assert.deepEqual(computeBrandWarnings({ hasCanvas: false, workspaceRoot: root }), []);
});

test("oversized share card is rejected", () => {
  const root = workspace({ site: { card: "custom" }, card: MAX_CARD_BYTES + 1 });
  const warnings = computeBrandWarnings({ hasCanvas: false, workspaceRoot: root });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /over 600 KB/);
});

test("games require an explicit type, custom card and feed banner", () => {
  const root = workspace({ card: 200 * 1024 });
  const warnings = computeBrandWarnings({ hasCanvas: true, workspaceRoot: root });
  assert.equal(warnings.length, 3);
  assert.ok(warnings.some((warning) => /type.*x:game/.test(warning)));
  assert.ok(warnings.some((warning) => /missing.*card/.test(warning)));
  assert.ok(warnings.some((warning) => /x-banner\.jpg/.test(warning)));
});

test("compliant game metadata and image assets pass", () => {
  const root = workspace({
    site: { type: "x:game", card: "custom" },
    card: 200 * 1024,
    banner: 200 * 1024,
  });
  assert.deepEqual(computeBrandWarnings({ hasCanvas: true, workspaceRoot: root }), []);
});

test("brand check CLI accepts supported flags and rejects unknown flags", () => {
  assert.deepEqual(parseBrandCheckArgs(["--game", "--root", "/tmp/project"]), {
    game: true,
    placeholderOk: false,
    root: "/tmp/project",
  });
  assert.equal(parseBrandCheckArgs(["--placeholder-ok"]).placeholderOk, true);
  assert.match(parseBrandCheckArgs(["--root"]).error, /--root needs a directory/);
  assert.match(parseBrandCheckArgs(["--unknown"]).error, /unexpected argument/);
});

test("brand check CLI returns a failing JSON result when required card is missing", () => {
  const root = workspace();
  const result = spawnSync(process.execPath, [SCRIPT, "--game", "--root", root], {
    encoding: "utf8",
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).ok, false);
});

test("siteDeclaresOgTypeGame reads the generic OG site metadata", () => {
  assert.equal(siteDeclaresOgTypeGame({ type: "x:game" }), true);
  assert.equal(siteDeclaresOgTypeGame({ type: "website" }), false);
  assert.equal(siteDeclaresOgTypeGame({}), false);
});
