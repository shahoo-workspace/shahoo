import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

for (const [file, upstream] of [
  ["Caddyfile", "app:3000"],
  ["Caddyfile.windows", "127.0.0.1:3000"],
]) {
  test(`${file} sanitizes forwarding at the direct edge without trusting client Forwarded`, () => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(source.includes(`reverse_proxy ${upstream} {`));
    for (const directive of [
      "header_up X-Real-IP {remote_host}",
      "header_up X-Forwarded-For {remote_host}",
      "header_up X-Forwarded-Proto {scheme}",
      "header_up -Forwarded",
    ]) {
      assert.ok(source.includes(directive), directive);
    }
  });
}

test("legacy IIS source proxies only TLS, redirects plain HTTP and adds HSTS on TLS responses", () => {
  const source = readFileSync(new URL("../web.config", import.meta.url), "utf8");
  // Policy contract, not an IIS emulator. Native Windows harness also parses XML.
  const inbound = source.match(/<rules>([\s\S]*?)<\/rules>/)?.[1] ?? "";
  const rules = [...inbound.matchAll(/<rule\b[^>]*>[\s\S]*?<\/rule>/g)].map((match) => match[0]);
  assert.equal(rules.length, 2);
  const [proxy, redirect] = rules;
  assert.ok(proxy.includes('<add input="{HTTPS}" pattern="^ON$" ignoreCase="true" />'));
  assert.ok(proxy.includes('stopProcessing="true"'));
  assert.ok(proxy.includes('<action type="Rewrite" url="http://127.0.0.1:3000/{R:1}" />'));
  const variables = [
    ...proxy.matchAll(/<set name="([^"]+)" value="([^"]*)" replace="true"\s*\/>/g),
  ];
  assert.equal(variables.length, 4);
  assert.deepEqual(Object.fromEntries(variables.map((match) => [match[1], match[2]])), {
    HTTP_X_FORWARDED_FOR: "{REMOTE_ADDR}",
    HTTP_X_REAL_IP: "{REMOTE_ADDR}",
    HTTP_X_FORWARDED_PROTO: "https",
    HTTP_FORWARDED: "",
  });

  assert.equal(
    redirect.includes("<conditions>"),
    false,
    "every non-TLS request must be redirected",
  );
  assert.ok(redirect.includes('stopProcessing="true"'));
  assert.ok(
    redirect.includes('type="Redirect" url="https://{HTTP_HOST}/{R:1}" redirectType="Permanent"'),
  );
  assert.equal(redirect.includes("127.0.0.1"), false, "plain HTTP must never reach the app");

  const outbound = source.match(/<outboundRules>([\s\S]*?)<\/outboundRules>/)?.[1] ?? "";
  assert.ok(outbound.includes('serverVariable="RESPONSE_Strict_Transport_Security"'));
  assert.ok(
    outbound.includes('<add input="{HTTPS}" pattern="^ON$" ignoreCase="true" />'),
    "HSTS only over TLS",
  );
  assert.ok(outbound.includes('value="max-age=31536000"'));
  assert.equal(source.includes("{HTTP_X_FORWARDED_FOR}"), false);
  assert.equal(source.includes("{HTTP_X_FORWARDED_PROTO}"), false);
});

for (const file of ["Caddyfile", "Caddyfile.windows"]) {
  test(`${file} sends a one-year HSTS header`, () => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(source, /Strict-Transport-Security "max-age=31536000[^"]*"/);
  });
}
