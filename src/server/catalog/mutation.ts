import type { CatalogResult } from "../../lib/catalog-types";

export async function runCatalogMutation(
  operation: () => Promise<CatalogResult>,
): Promise<CatalogResult> {
  try {
    return await operation();
  } catch {
    const reference = crypto.randomUUID().slice(0, 8);
    // Do not inspect/serialize the rejection: driver errors can contain private SQL or URLs.
    console.error(`[admin.catalog:${reference}] mutation failed`);
    return { ok: false, message: `ذخیره انجام نشد؛ خطای فنی ثبت شد. کد پیگیری: ${reference}` };
  }
}
