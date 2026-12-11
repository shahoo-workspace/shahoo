import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { canonicalLink, sitemapXml } from "../../lib/seo.ts";

test("publicPaths queries published CMS fixtures using their registered root/custom routes", async (t) => {
  assert.ok(!process.env.DATABASE_URL, "This fixture requires an isolated embedded database");
  assert.notEqual(process.env.NODE_ENV, "production");
  assert.notEqual(process.env.SEED_DEMO, "1");
  const { getPglite } = await import("../../lib/db.ts");
  const pg = await getPglite();
  t.after(() => pg.close());
  const migrations = new URL("../../../migrations/", import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(new URL(name, migrations), "utf8"));
  }
  const roots = ["about", "contact", "shipping", "returns", "privacy", "terms"];
  for (const slug of [...roots, "release-example", "draft-only"]) {
    await pg.query(
      "insert into site_pages(id,slug,title,body,is_published) values($1,$2,$3,$4,$5)",
      [`fixture-${slug}`, slug, "Synthetic page", "Synthetic content", slug !== "draft-only"],
    );
  }
  const { publicPaths } = await import("./paths.ts");
  const paths = await publicPaths();
  for (const slug of roots) {
    assert.ok(paths.includes(`/${slug}`));
    assert.ok(!paths.includes(`/pages/${slug}`));
  }
  assert.ok(paths.includes("/pages/release-example"));
  assert.ok(!paths.includes("/release-example"));
  assert.ok(!paths.some((path) => path.includes("draft-only")));
  const origin = "https://synthetic.invalid";
  const xml = sitemapXml(origin, paths);
  const canonical = canonicalLink(origin, "/pages/release-example")[0].href;
  assert.ok(xml.includes(`<loc>${canonical}</loc>`));
  for (const path of ["/admin", "/account", "/checkout", "/order"]) {
    assert.ok(!paths.includes(path));
    assert.ok(!sitemapXml(origin, [...paths, path]).includes(`<loc>${origin}${path}</loc>`));
  }
});
