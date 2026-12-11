#!/usr/bin/env node
/**
 * Share-card checks used by browser-smoke.mjs and available as a standalone
 * release check. Game-like apps require a custom card, explicit X game type,
 * and a feed banner. Plain utilities may use the documented card exception.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const OG_SITE_REL_PATH = "src/lib/og/site.json";
export const MAX_CARD_BYTES = 600 * 1024;

function readOgSite(workspaceRoot) {
  try {
    const parsed = JSON.parse(readFileSync(join(workspaceRoot, OG_SITE_REL_PATH), "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function siteHasCustomCard(site = {}) {
  return String(site.card ?? "").toLowerCase() === "custom";
}

export function siteDeclaresOgTypeGame(site) {
  return String(site?.type ?? "").toLowerCase() === "x:game";
}

export function computeBrandWarnings({ hasCanvas, workspaceRoot = "/workspace" }) {
  const sitePath = join(workspaceRoot, OG_SITE_REL_PATH);
  const site = readOgSite(workspaceRoot);
  const cardPath = [
    join(workspaceRoot, "public/og.jpg"),
    join(workspaceRoot, "public/og.png"),
  ].find(existsSync);
  const warnings = [];

  if (cardPath) {
    if (statSync(cardPath).size > MAX_CARD_BYTES) {
      warnings.push(
        `BRAND WARNING: ${cardPath} is over 600 KB; compress the card for link scrapers.`,
      );
    }
    if (!siteHasCustomCard(site)) {
      warnings.push(`BRAND WARNING: ${sitePath} must declare "card": "custom" for ${cardPath}.`);
    }
  } else if (hasCanvas) {
    warnings.push(
      `BRAND WARNING: ${join(workspaceRoot, "public/og.jpg")} is missing; provide an approved 1200x630 share card.`,
    );
  } else {
    warnings.push(`BRAND ${hasCanvas ? "WARNING" : "NOTE"}: no custom public/og.jpg is present.`);
  }

  if (hasCanvas && !siteDeclaresOgTypeGame(site)) {
    warnings.push(
      `BRAND WARNING: ${sitePath} must declare "type": "x:game" for game-card metadata.`,
    );
  }

  if (hasCanvas && cardPath) {
    const bannerPath = join(workspaceRoot, "public/x-banner.jpg");
    if (!existsSync(bannerPath)) {
      warnings.push(`BRAND WARNING: ${bannerPath} is missing for the X feed card.`);
    } else if (statSync(bannerPath).size > MAX_CARD_BYTES) {
      warnings.push(`BRAND WARNING: ${bannerPath} is over 600 KB; compress the feed card.`);
    }
  }

  return warnings;
}

export function parseBrandCheckArgs(argv) {
  const usage = "usage: node scripts/brand-check.mjs [--game] [--placeholder-ok] [--root <dir>]";
  let game = false;
  let placeholderOk = false;
  let root = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--game") game = true;
    else if (argv[i] === "--placeholder-ok") placeholderOk = true;
    else if (argv[i] === "--root") {
      root = argv[++i];
      if (root === undefined) return { error: `--root needs a directory — ${usage}` };
    } else return { error: `unexpected argument: ${argv[i]} — ${usage}` };
  }
  return { game, placeholderOk, root };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseBrandCheckArgs(process.argv.slice(2));
  if (args.error) {
    console.error(JSON.stringify({ ok: false, error: args.error }, null, 2));
    process.exit(1);
  }
  const workspaceRoot = args.root ?? join(dirname(fileURLToPath(import.meta.url)), "..");
  const messages = computeBrandWarnings({ hasCanvas: args.game, workspaceRoot });
  const warnings = messages.filter((message) => message.startsWith("BRAND WARNING:"));
  if (args.placeholderOk && !args.game) {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].startsWith("BRAND NOTE:")) messages.splice(i, 1);
    }
  }
  console.log(
    JSON.stringify(
      {
        ok: warnings.length === 0,
        workspaceRoot,
        warnings: warnings.length,
        messages,
      },
      null,
      2,
    ),
  );
  process.exitCode = warnings.length === 0 ? 0 : 1;
}
