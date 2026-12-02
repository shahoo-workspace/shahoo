import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import test from "node:test";
import spawn from "cross-spawn";

// GHSA-ghv9-86vm-4v8m: synthetic batch forwarding outside node_modules/.bin.
// The only possible injected command writes a harmless marker in this private temp.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "shahoo-spawn-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const capture = join(dir, "capture.mjs");
  writeFileSync(
    capture,
    'import {writeFileSync} from "node:fs"; writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\n',
  );
  const batch = join(dir, "forward arguments.cmd");
  writeFileSync(batch, `@"${process.execPath}" "${capture}" %*\r\n`);
  return {
    dir,
    batch,
    env: {
      SystemRoot: process.env.SystemRoot,
      ComSpec: process.env.ComSpec,
      PATH: `${dirname(process.execPath)};${process.env.SystemRoot}\\System32`,
      PATHEXT: ".COM;.EXE;.BAT;.CMD",
    },
  };
}

test(
  "Windows batch forwarding preserves quote/ampersand input without executing it",
  { skip: process.platform !== "win32" },
  (t) => {
    const f = fixture(t);
    const input = '" & echo synthetic>injected.txt & "';
    const result = spawn.sync(f.batch, [input], {
      cwd: f.dir,
      env: f.env,
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0);
    assert.equal(existsSync(join(f.dir, "injected.txt")), false);
    assert.deepEqual(JSON.parse(readFileSync(join(f.dir, "args.json"), "utf8")), [input]);
  },
);

test(
  "Windows batch forwarding rejects unescapable line breaks before launch",
  { skip: process.platform !== "win32" },
  (t) => {
    const f = fixture(t);
    assert.throws(
      () => spawn.sync(f.batch, ["one\ntwo"], { cwd: f.dir, env: f.env, timeout: 10_000 }),
      TypeError,
    );
    assert.equal(existsSync(join(f.dir, "args.json")), false);
  },
);
