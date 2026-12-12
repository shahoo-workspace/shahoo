// Real PNG/verdict smoke, separate from the browser-free project suite.
// Works on native Windows and POSIX; all HTTP and artifacts are synthetic/local.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "shahoo-browser-smoke-"));
const server = createServer((req, res) => {
  if (req.url === "/__app-env") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ VITE_AUTH_ENABLED: false }));
  } else {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(
      '<!doctype html><meta name="viewport" content="width=device-width"><title>SHAHOO synthetic smoke</title><p>Local synthetic browser fixture</p>',
    );
  }
});
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  async function smoke(name, baseline, expectedCode = 0) {
    const args = [
      fileURLToPath(new URL("./browser-smoke.mjs", import.meta.url)),
      url,
      join(root, name),
    ];
    if (baseline) args.push("--baseline", baseline);
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        env: { ...process.env, BROWSER_SMOKE_OUTPUT_ROOT: root, BROWSER_ALLOW_EXTERNAL_HOST: "0" },
        stdio: ["ignore", "ignore", "pipe"],
        timeout: 120000,
      });
      let errors = "";
      child.stderr.on("data", (chunk) => {
        errors += chunk;
      });
      child.once("error", reject);
      child.once("exit", (code) =>
        code === expectedCode ? resolve(code) : reject(new Error(`smoke exit ${code}: ${errors}`)),
      );
    });
    assert.equal(code, expectedCode);
  }
  await smoke("first.png");
  await smoke("second.png", join(root, "first.json"));
  // These must fail before launching a browser or overwriting prior evidence.
  const priorBytes = readFileSync(join(root, "first.json"));
  await smoke("first.png", join(root, "first.json"), 1);
  await smoke("first.png", join(root, "first.png"), 1);
  assert.deepEqual(readFileSync(join(root, "first.json")), priorBytes);
  assert.deepEqual(readdirSync(root).sort(), [
    "first-mobile.png",
    "first.json",
    "first.png",
    "second-mobile.png",
    "second.json",
    "second.png",
  ]);
  for (const name of ["first.png", "first-mobile.png", "second.png", "second-mobile.png"]) {
    assert.equal(readFileSync(join(root, name)).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
  const verdict = JSON.parse(readFileSync(join(root, "second.json"), "utf8"));
  assert.equal(verdict.divergesFromBaseline, false);
  for (const view of Object.values(verdict.viewports)) {
    assert.equal(view.status, 200);
    assert.equal(view.horizontalOverflow, false);
    assert.deepEqual(view.consoleErrors, []);
    assert.deepEqual(view.pageErrors, []);
    assert.ok(view.screenshot.startsWith(root));
  }
  console.log(
    "PASS: native loopback smoke; four PNGs, two confined verdicts, distinct baseline; temporary artifacts removed",
  );
} finally {
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
}
