import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { brandImage } from "./brand-assets.ts";

test("stock logos map to existing display-size files; custom logos pass through", () => {
  for (const [src, slot] of [
    ["/assets/brand/shahoo-logo-minimal.png", "header"],
    ["/assets/brand/shahoo-logo-primary.png", "footer"],
    ["/assets/brand/shahoo-logo-primary.png", "hero"],
  ] as const) {
    const image = brandImage(src, slot);
    assert.notEqual(image.src, src);
    assert.ok(existsSync(`public${image.src}`), image.src);
    assert.ok(image.width && image.height);
  }
  assert.deepEqual(brandImage("/media/file/abc", "header"), { src: "/media/file/abc" });
});
