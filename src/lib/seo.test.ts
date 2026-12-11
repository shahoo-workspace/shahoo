import assert from "node:assert/strict";
import test from "node:test";
import {
  absoluteUrl,
  isIndexablePath,
  jsonLd,
  productLd,
  robotsTxt,
  sitemapXml,
  socialMeta,
} from "./seo.ts";

test("private and unsafe paths stay out of the sitemap", () => {
  assert.equal(isIndexablePath("/admin"), false);
  assert.equal(isIndexablePath("/admin/orders"), false);
  assert.equal(isIndexablePath("/order/SH-1"), false);
  assert.equal(isIndexablePath("/checkout"), false);
  assert.equal(isIndexablePath("//evil.example"), false);
  assert.equal(isIndexablePath("/product/black-seed"), true);
  const xml = sitemapXml("https://shop.example", [
    "/product/a&b",
    "/admin",
    "/account",
    "/product/a&b",
  ]);
  const encoded = "a" + "&" + "amp;b";
  assert.match(xml, new RegExp(encoded));
  assert.equal(xml.includes("/admin"), false);
  assert.equal(xml.includes("/account"), false);
  assert.equal(xml.split(encoded).length, 2);
});

test("robots points at the sitemap and blocks the desk", () => {
  const text = robotsTxt("https://shop.example");
  assert.match(text, /Disallow: \/admin/);
  assert.match(text, /Sitemap: https:\/\/shop\.example\/sitemap\.xml/);
  assert.equal(robotsTxt("not a host").includes("Sitemap:"), false);
  assert.equal(absoluteUrl("http://", "/products"), null);
});

test("product structured data has no rating and stores rials", () => {
  const data = productLd({
    origin: "https://shop.example",
    name: "روغن <سیاه>",
    description: "پرس سرد",
    slug: "black",
    sku: "SKU-1",
    priceIrr: 28900000,
    inStock: true,
    imageUrl: "",
  });
  const raw = jsonLd(data);
  assert.equal(raw.includes("aggregateRating"), false);
  assert.equal(raw.includes("review"), false);
  assert.match(raw, /"priceCurrency":"IRR"/);
  assert.match(raw, /"price":"28900000"/);
  assert.match(raw, /\\u003c/);
});

test("T20: share tags use absolute URLs and fall back to the default image", () => {
  const meta = socialMeta({
    origin: "https://shahoo.example",
    path: "/product/sesame",
    title: "روغن",
    description: "توضیح",
    image: "/media/file/abc",
    type: "product",
  });
  const get = (key: string) =>
    meta.find((m) => ("property" in m ? m.property : m.name) === key)?.content;
  assert.equal(get("og:image"), "https://shahoo.example/media/file/abc");
  assert.equal(get("og:url"), "https://shahoo.example/product/sesame");
  assert.equal(get("og:type"), "product");
  const fallback = socialMeta({
    origin: "https://shahoo.example",
    title: "t",
    description: "d",
    image: "https://evil.example/x.jpg",
  });
  assert.equal(
    fallback.find((m) => "property" in m && m.property === "og:image")?.content,
    "https://shahoo.example/og.jpg",
  );
  const noOrigin = socialMeta({ origin: "", title: "t", description: "d" });
  assert.equal(
    noOrigin.some((m) => "property" in m && (m.property === "og:image" || m.property === "og:url")),
    false,
    "never a relative og:image",
  );
});
