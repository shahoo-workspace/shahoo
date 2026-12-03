import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

for (const [file, upstream] of [["Caddyfile", "app:3000"], ["Caddyfile.windows", "127.0.0.1:3000"]]) {
  test(`${file} sanitizes forwarding at the direct edge without trusting client Forwarded`, () => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(source.includes(`reverse_proxy ${upstream} {`));
    for (const directive of ["header_up X-Real-IP {remote_host}", "header_up X-Forwarded-For {remote_host}", "header_up X-Forwarded-Proto {scheme}", "header_up -Forwarded"]) {
      assert.ok(source.includes(directive), directive);
    }
  });
}

test("legacy IIS source binds HTTPS to its connection and overwrites client forwarding in both branches", () => {
  const source = readFileSync(new URL("../web.config", import.meta.url), "utf8");
  // Policy contract, not an IIS emulator. Native Windows harness also parses XML.
  const rules = [...source.matchAll(/<rule\b[^>]*>[\s\S]*?<\/rule>/g)].map((match) => match[0]);
  assert.equal(rules.length, 2);
  assert.ok(rules[0].includes('<add input="{HTTPS}" pattern="^ON$" ignoreCase="true" />'));
  assert.equal(rules[1].includes("<conditions>"), false, "non-TLS fallback must not retain an unsanitized path");
  for (const [index, rule] of rules.entries()) {
    assert.ok(rule.includes('stopProcessing="true"'));
    assert.ok(rule.includes('<action type="Rewrite" url="http://127.0.0.1:3000/{R:1}" />'));
    const variables = [...rule.matchAll(/<set name="([^"]+)" value="([^"]*)" replace="true"\s*\/>/g)];
    assert.equal(variables.length, 4);
    const values = Object.fromEntries(variables.map((match) => [match[1], match[2]]));
    assert.deepEqual(values, { HTTP_X_FORWARDED_FOR: "{REMOTE_ADDR}", HTTP_X_REAL_IP: "{REMOTE_ADDR}", HTTP_X_FORWARDED_PROTO: index === 0 ? "https" : "http", HTTP_FORWARDED: "" });
  }
  assert.equal(source.includes("{HTTP_X_FORWARDED_FOR}"), false);
  assert.equal(source.includes("{HTTP_X_FORWARDED_PROTO}"), false);
});
