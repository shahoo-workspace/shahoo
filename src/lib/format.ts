import { irrToToman } from "./money.ts";
import { formatFaNumber, toPersianDigits } from "./digits.ts";

export { irrToToman };

export function toPersianNum(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return toPersianDigits(String(value));
}

/** Amount in toman with Persian digits and separators, e.g. ۱٬۹۹۰٬۰۰۰ تومان. */
export function formatTomanFromIrr(irr: number): string {
  return `${formatFaNumber(irrToToman(irr))} تومان`;
}
