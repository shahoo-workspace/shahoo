import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db/client";
import { ensureSeed } from "../db/seed";
import { articles, products, sitePages } from "../db/schema";
import { readOilGuideSitemapPaths } from "../oil-encyclopedia/guide";

const FIXED = ["/", "/products", "/magazine", "/oil-guide", "/contact"];
// Only these CMS pages have dedicated root routes; other pages use /pages/$pageSlug.
const ROOT_PAGES = new Set(["about", "contact", "shipping", "returns", "privacy", "terms"]);

export async function publicPaths(): Promise<string[]> {
  await ensureSeed();
  const db = await getDb();
  const [productRows, articleRows, pageRows, oilGuidePaths] = await Promise.all([
    db
      .select({ slug: products.slug })
      .from(products)
      .where(and(eq(products.status, "published"), isNull(products.deletedAt))),
    db
      .select({ slug: articles.slug })
      .from(articles)
      .where(and(eq(articles.status, "published"), isNull(articles.deletedAt))),
    db.select({ slug: sitePages.slug }).from(sitePages).where(eq(sitePages.isPublished, true)),
    readOilGuideSitemapPaths(),
  ]);
  return [
    ...FIXED,
    ...pageRows.map((row) => (ROOT_PAGES.has(row.slug) ? `/${row.slug}` : `/pages/${row.slug}`)),
    ...productRows.map((row) => `/product/${row.slug}`),
    ...articleRows.map((row) => `/magazine/${row.slug}`),
    ...oilGuidePaths,
  ];
}
