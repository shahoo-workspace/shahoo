import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  browserOutputRoot,
  checkedArtifact,
  containedPath,
  smokeOutputPaths,
} from "./browser-output.mjs";

function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "shahoo-browser-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, "lab");
  mkdirSync(root);
  return { dir, root };
}

test("default is an ignored repository-contained lab; explicit root must exist and be absolute", (t) => {
  const { dir, root } = fixture(t);
  assert.equal(browserOutputRoot(undefined, dir), path.join(dir, "artifacts", "browser-smoke"));
  assert.equal(browserOutputRoot(root, dir), root);
  assert.throws(() => browserOutputRoot("relative", dir), /absolute/);
  assert.throws(() => browserOutputRoot(path.join(dir, "missing"), dir), /already exist/);
  assert.throws(() => browserOutputRoot(path.parse(dir).root, dir), /Filesystem root/);
});

test("POSIX containment rejects traversal, prefix siblings and root itself", () => {
  assert.equal(containedPath("/lab/a/../ok.png", "/lab", path.posix), "/lab/ok.png");
  for (const candidate of ["/lab/../escape.png", "/lab-other/a.png", "/lab", "/etc/passwd"]) {
    assert.throws(() => containedPath(candidate, "/lab", path.posix));
  }
});

test("Windows containment handles drive letters, casing and mixed separators safely", () => {
  assert.equal(
    containedPath("c:/LAB/nested/ok.png", "C:\\lab", path.win32),
    "c:\\LAB\\nested\\ok.png",
  );
  for (const candidate of [
    "C:\\lab\\..\\escape.png",
    "C:\\lab-other\\a.png",
    "D:\\lab\\a.png",
    "C:\\lab",
    "\\\\server\\share\\a.png",
    "\\\\?\\C:\\lab\\a.png",
    "C:\\lab\\a.png:stream",
    "C:\\lab\\NUL.png",
    "C:\\lab\\dir.\\a.png",
    "C:\\lab\\dir \\a.png",
  ]) {
    assert.throws(() => containedPath(candidate, "C:\\lab", path.win32), candidate);
  }
});

test("outputs and baseline cannot traverse outside root or collide", (t) => {
  const { root, dir } = fixture(t);
  const outputs = smokeOutputPaths(undefined, undefined, root);
  assert.equal(outputs.desktop, path.join(root, "preview.png"));
  for (const prior of [outputs.desktop, outputs.mobile, outputs.verdict]) {
    assert.throws(() => smokeOutputPaths(outputs.desktop, prior, root), /distinct/);
  }
  assert.throws(() => smokeOutputPaths(path.join(dir, "escape.png"), null, root));
  assert.throws(() => smokeOutputPaths(outputs.desktop, path.join(dir, "outside.json"), root));
  assert.throws(() => smokeOutputPaths(path.join(root, "output.json"), null, root), /png/);
  if (process.platform === "win32") {
    assert.throws(
      () => smokeOutputPaths(outputs.desktop, outputs.verdict.toUpperCase(), root),
      /distinct/,
    );
  }
});

test("rejects symlink/junction roots, ancestors, output files and baselines without writing through them", (t) => {
  const { root, dir } = fixture(t);
  const outside = path.join(dir, "outside");
  mkdirSync(outside);
  const link = path.join(root, "link");
  symlinkSync(outside, link, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => checkedArtifact(path.join(link, "out.png"), root), /Symlink/);
  assert.throws(() => browserOutputRoot(link, dir), /Symlink/);
  assert.throws(() => browserOutputRoot(path.join(link, "new-root"), dir), /Symlink/);
  const secret = path.join(outside, "fixture.txt");
  writeFileSync(secret, "synthetic fixture");
  const fileLink = path.join(root, "file.png");
  symlinkSync(secret, fileLink, "file");
  assert.throws(() => checkedArtifact(fileLink, root), /Symlink/);
  assert.throws(() => smokeOutputPaths(path.join(root, "ok.png"), fileLink, root), /Symlink/);
});

test("rejects hard-linked files and non-file output endpoints", (t) => {
  const { root, dir } = fixture(t);
  const original = path.join(dir, "original.json");
  writeFileSync(original, "synthetic fixture");
  const linked = path.join(root, "linked.json");
  linkSync(original, linked);
  assert.throws(() => checkedArtifact(linked, root), /Hard-linked/);
  assert.throws(() => checkedArtifact(root, root));
  const folder = path.join(root, "folder.png");
  mkdirSync(folder);
  assert.throws(() => checkedArtifact(folder, root), /type/);
});

test("revalidation catches a parent replaced by a junction after path selection", (t) => {
  const { root, dir } = fixture(t);
  const nested = path.join(root, "nested");
  mkdirSync(nested);
  const output = checkedArtifact(path.join(nested, "out.png"), root);
  rmSync(nested, { recursive: true });
  symlinkSync(dir, nested, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => checkedArtifact(output, root), /Symlink/);
});
