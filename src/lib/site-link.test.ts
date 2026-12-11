import assert from "node:assert/strict";
import test from "node:test";
import { isPlainClick, spaHref } from "./site-link.ts";

test("only same-site page paths use the client router", () => {
  assert.equal(spaHref("/products?category=oil"), "/products?category=oil");
  assert.equal(spaHref("/oil-guide#start"), "/oil-guide#start");
  assert.equal(spaHref("/"), "/");
  for (const href of [
    "https://example.com",
    "//evil.example",
    "/\\evil",
    "mailto:a@b.c",
    "tel:021",
    "#top",
    "/api/health",
    "/media/file/x",
    "/sitemap.xml",
    "/files/catalog.pdf",
    "javascript:alert(1)",
  ]) {
    assert.equal(spaHref(href), null, href);
  }
});

test("modified or targeted clicks stay with the browser", () => {
  const base = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  };
  assert.equal(isPlainClick(base), true);
  assert.equal(isPlainClick({ ...base, ctrlKey: true }), false);
  assert.equal(isPlainClick({ ...base, button: 1 }), false);
  assert.equal(isPlainClick(base, "_blank"), false);
  assert.equal(isPlainClick({ ...base, defaultPrevented: true }), false);
});
