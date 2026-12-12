/** Local browser artifacts only. The lab root must be private to the operator;
 * these checks do not authorize an untrusted process to mutate it concurrently. */
import { lstatSync, mkdirSync } from "node:fs";
import path from "node:path";
import { derivedPaths } from "./browser-smoke-verdict.mjs";

// Export the lexical part for genuine Windows path semantics on POSIX as well.
export function containedPath(target, root, paths = path) {
  const abs = paths.resolve(target);
  const base = paths.resolve(root);
  if (paths === path.win32 || (paths === path && process.platform === "win32")) {
    for (const value of [abs, base]) {
      if (!/^[a-z]:\\/i.test(value))
        throw new Error("Use a local absolute drive path, not UNC/device paths");
      const parts = value.slice(3).split("\\");
      if (
        parts.some(
          (part) =>
            /[:]|[. ]$/.test(part) ||
            /^(con|conin\$|conout\$|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
        )
      ) {
        throw new Error("Ambiguous Windows path or alternate data stream");
      }
    }
  }
  const rel = paths.relative(base, abs);
  if (!rel || rel === ".." || rel.startsWith(`..${paths.sep}`) || paths.isAbsolute(rel)) {
    throw new Error("Artifact path must be strictly inside the approved root");
  }
  return abs;
}

function info(file) {
  try {
    return lstatSync(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Inspect every existing component, including ancestors of the approved root.
// Node reports Windows junctions as symbolic links; never realpath them away.
function inspect(file, directory = false) {
  const parent = path.dirname(file);
  if (parent !== file) inspect(parent, true);
  const stat = info(file);
  if (!stat) return;
  if (stat.isSymbolicLink()) throw new Error("Symlink/junction paths are not permitted");
  if (directory ? !stat.isDirectory() : !stat.isFile())
    throw new Error("Unexpected artifact path type");
  if (!directory && stat.nlink !== 1)
    throw new Error("Hard-linked artifact files are not permitted");
}

export function browserOutputRoot(configured, repositoryRoot) {
  const root = configured || path.join(repositoryRoot, "artifacts", "browser-smoke");
  if (!path.isAbsolute(root)) throw new Error("BROWSER_SMOKE_OUTPUT_ROOT must be absolute");
  if (path.resolve(root) === path.parse(path.resolve(root)).root)
    throw new Error("Filesystem root is not a lab directory");
  // Validate Windows aliases even when the root has no child yet.
  containedPath(path.join(root, "probe.png"), root);
  inspect(path.resolve(root), true);
  if (configured && !info(root)?.isDirectory())
    throw new Error("Configured lab root must already exist");
  if (!configured) mkdirSync(root, { recursive: true });
  inspect(path.resolve(root), true);
  return path.resolve(root);
}

export function checkedArtifact(target, root) {
  const abs = containedPath(target, root);
  inspect(abs);
  return abs;
}

export function smokeOutputPaths(outPng, baseline, root) {
  const desktop = checkedArtifact(outPng || path.join(root, "preview.png"), root);
  if (!/\.png$/i.test(desktop)) throw new Error("Screenshot output must have a .png extension");
  const derived = derivedPaths(desktop);
  const mobile = checkedArtifact(derived.mobilePng, root);
  const verdict = checkedArtifact(derived.verdictJson, root);
  const prior = baseline ? checkedArtifact(baseline, root) : null;
  // Check all outputs, not just JSON. Windows aliases are case-insensitive.
  const key = (file) => (process.platform === "win32" ? file.toLowerCase() : file);
  const sameFile = (file) => {
    if (key(file) === key(prior)) return true;
    const outputStat = info(file),
      baselineStat = info(prior);
    // Also rejects Windows short-name aliases for an existing baseline.
    return (
      outputStat &&
      baselineStat &&
      outputStat.dev === baselineStat.dev &&
      outputStat.ino === baselineStat.ino
    );
  };
  if (prior && [desktop, mobile, verdict].some(sameFile)) {
    throw new Error("Baseline must be distinct from every output file");
  }
  return { desktop, mobile, verdict, baseline: prior };
}
