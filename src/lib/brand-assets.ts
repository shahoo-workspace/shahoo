/**
 * Display-size copies of the stock brand logos (T19). The originals stay at
 * their URLs (settings, invoices, structured data and existing databases point
 * at them), but pages show a resized WebP with the same artwork and aspect
 * ratio. Custom logos uploaded in the admin are returned unchanged.
 */
export type BrandSlot = "header" | "footer" | "hero";

interface Variant {
  src: string;
  width: number;
  height: number;
}

const VARIANTS: Record<string, Partial<Record<BrandSlot, Variant>>> = {
  "/assets/brand/shahoo-logo-minimal.png": {
    header: { src: "/assets/brand/shahoo-logo-minimal-h160.webp", width: 140, height: 160 },
    footer: { src: "/assets/brand/shahoo-logo-minimal-h160.webp", width: 140, height: 160 },
  },
  "/assets/brand/shahoo-logo-primary.png": {
    header: { src: "/assets/brand/shahoo-logo-primary-h288.webp", width: 219, height: 288 },
    footer: { src: "/assets/brand/shahoo-logo-primary-h288.webp", width: 219, height: 288 },
    hero: { src: "/assets/brand/shahoo-logo-primary-h640.webp", width: 487, height: 640 },
  },
};

export function brandImage(
  src: string,
  slot: BrandSlot,
): { src: string; width?: number; height?: number } {
  return VARIANTS[src]?.[slot] ?? { src };
}
