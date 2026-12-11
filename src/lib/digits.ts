/** One place for Persian/Arabic-Indic digit handling and Persian number display (T28). */
export const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** Persian thousands separator (U+066C), as Intl fa-IR prints it. */
export const PERSIAN_GROUP_SEPARATOR = "٬";

/** The ASCII digit for a Latin, Persian or Arabic-Indic digit character, else null. */
export function latinDigit(char: string): string | null {
  if (char.length === 1 && char >= "0" && char <= "9") return char;
  const persian = PERSIAN_DIGITS.indexOf(char);
  if (persian >= 0) return String(persian);
  const arabic = ARABIC_DIGITS.indexOf(char);
  if (arabic >= 0) return String(arabic);
  return null;
}

/** Replaces Persian and Arabic-Indic digits with ASCII digits; other characters stay. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (char) => latinDigit(char) ?? char);
}

/** Replaces ASCII digits with Persian digits; other characters stay. */
export function toPersianDigits(value: string): string {
  return value.replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

/**
 * Persian digits with Persian thousands separators, e.g. 1990000 -> ۱٬۹۹۰٬۰۰۰.
 * Built without Intl so server and browser always print the same string.
 */
export function formatFaNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  const negative = value < 0;
  const [whole, fraction] = Math.abs(value).toString().split(".");
  const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, PERSIAN_GROUP_SEPARATOR);
  return `${negative ? "\u200e\u2212" : ""}${toPersianDigits(grouped)}${fraction ? `٫${toPersianDigits(fraction)}` : ""}`;
}
