#!/usr/bin/env node
// Synthetic loopback-only Caddy contract; no app, database, IIS or provider operation.
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

if (process.env.NODE_ENV !== "test" || process.env.DATABASE_URL || process.env.NEON_DATABASE_URL)
  throw new Error("Proxy fixture requires test mode with database URLs unset");
const docker = process.argv.includes("--docker");
if (
  process.argv.slice(2).some((arg) => arg !== "--docker") ||
  (docker && process.platform === "win32")
)
  throw new Error("Unsupported proxy fixture mode");
const image = "caddy@sha256:4851e54a46b206517c574821bb5cc67f170d2156041e9fbc4c9193b45e84a75b";
const binary = process.platform === "win32" ? "caddy.exe" : "caddy";
const dockerArgs = ["--host=unix:///var/run/docker.sock"];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (docker) execFileSync("docker", [...dockerArgs, "image", "inspect", image], { stdio: "ignore" });
else assert.match(execFileSync(binary, ["version"], { encoding: "utf8" }), /^v2\.11\.9(?:\s|$)/);

function get(port, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path: "/__synthetic_proxy_contract__",
        method: "GET",
        headers,
        agent: false,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (part) => {
          body += part;
          if (body.length > 4096) req.destroy(new Error("Fixture response exceeded limit"));
        });
        res.on("error", reject);
        res.on("end", () => {
          try {
            assert.equal(res.statusCode, 200);
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.setTimeout(2000, () => req.destroy(new Error("Fixture request timeout")));
    req.on("error", reject);
    req.end();
  });
}
async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

for (const [template, upstream] of [
  ["Caddyfile", "app:3000"],
  ["Caddyfile.windows", "127.0.0.1:3000"],
]) {
  const dir = await mkdtemp(join(tmpdir(), "shahoo-proxy-fixture-"));
  const name = "shahoo-proxy-" + randomUUID();
  let child;
  let spawnError;
  const backend = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify(
        Object.fromEntries(
          ["x-forwarded-for", "x-real-ip", "x-forwarded-proto", "forwarded"].map((key) => [
            key,
            req.headers[key] ?? null,
          ]),
        ),
      ),
    );
  });
  try {
    const backendPort = await listen(backend);
    const reservation = createServer();
    const proxyPort = await listen(reservation);
    await new Promise((resolve) => reservation.close(resolve));
    let source = await readFile(new URL(`../${template}`, import.meta.url), "utf8");
    assert.equal(source.split("{$APP_DOMAIN}, www.{$APP_DOMAIN} {").length, 2);
    assert.equal(source.split(`reverse_proxy ${upstream} {`).length, 2);
    const log = docker ? "/fixture/access.log" : join(dir, "access.log").replaceAll("\\", "/");
    source = source
      .replace(/^\{\s*$/m, "{\n    auto_https off")
      .replace(
        "{$APP_DOMAIN}, www.{$APP_DOMAIN} {",
        `http://127.0.0.1:${proxyPort} {\n    bind 127.0.0.1`,
      )
      .replace(`reverse_proxy ${upstream} {`, `reverse_proxy 127.0.0.1:${backendPort} {`)
      .replace(/output file [^\n{]+\{/g, `output file ${JSON.stringify(log)} {`);
    assert.equal(source.includes("{$"), false, "fixture must not inherit deployment variables");
    for (const match of source.matchAll(/https?:\/\/[^\s{}"]+/g))
      assert.equal(
        new URL(match[0]).hostname,
        "127.0.0.1",
        "fixture refuses external provider URLs",
      );
    const config = join(dir, "Caddyfile");
    await writeFile(config, source);
    const env = Object.fromEntries(
      ["PATH", "SystemRoot", "TEMP", "TMP"]
        .filter((key) => process.env[key])
        .map((key) => [key, process.env[key]]),
    );
    Object.assign(env, {
      XDG_CONFIG_HOME: join(dir, "config"),
      XDG_DATA_HOME: join(dir, "data"),
      APPDATA: join(dir, "appdata"),
    });
    const args = docker
      ? [
          ...dockerArgs,
          "run",
          "--rm",
          "--pull=never",
          "--name",
          name,
          "--network",
          "host",
          "--read-only",
          "--tmpfs",
          "/config",
          "--tmpfs",
          "/data",
          "--tmpfs",
          "/tmp",
          "--tmpfs",
          "/srv",
          "--workdir",
          "/srv",
          "-v",
          `${dir}:/fixture`,
          image,
          "caddy",
          "run",
          "--config",
          "/fixture/Caddyfile",
          "--adapter",
          "caddyfile",
        ]
      : ["run", "--config", config, "--adapter", "caddyfile"];
    child = spawn(docker ? "docker" : binary, args, { cwd: dir, env, stdio: "ignore" });
    child.on("error", (error) => {
      spawnError = error;
    });
    const deadline = Date.now() + 15000;
    let ready = false;
    while (Date.now() < deadline && !spawnError && child.exitCode === null) {
      try {
        await get(proxyPort);
        ready = true;
        break;
      } catch {
        await delay(100);
      }
    }
    assert.ok(ready, "isolated Caddy fixture did not become ready");
    for (const headers of [
      {},
      {
        "x-forwarded-for": "192.0.2.99, 2001:db8::99",
        "x-real-ip": "192.0.2.99",
        "x-forwarded-proto": "https",
        forwarded: "for=192.0.2.99;proto=https",
      },
      { "x-forwarded-for": "2001:0db8:0:0:0:0:0:99", forwarded: "for=unknown" },
    ]) {
      assert.deepEqual(await get(proxyPort, headers), {
        "x-forwarded-for": "127.0.0.1",
        "x-real-ip": "127.0.0.1",
        "x-forwarded-proto": "http",
        forwarded: null,
      });
    }
    console.log(
      `PASS: ${template} real loopback Caddy rejected forged forwarding (three synthetic requests).`,
    );
  } finally {
    if (docker) {
      try {
        execFileSync("docker", [...dockerArgs, "rm", "-f", name], { stdio: "ignore" });
      } catch {
        /* Own container may already be removed. */
      }
    }
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      const deadline = Date.now() + 3000;
      while (child.exitCode === null && Date.now() < deadline) await delay(50);
      if (child.exitCode === null) child.kill("SIGKILL");
    }
    await new Promise((resolve) => backend.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}
