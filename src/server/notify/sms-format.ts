/** Short, provider-safe SMS values. Money is stored in IRR and shown in Toman. */
export function formatTomanForSms(amountIrr: number): string {
  const toman = Math.floor(Math.max(0, Number(amountIrr) || 0) / 10);
  return `${new Intl.NumberFormat("fa-IR").format(toman)} تومان`;
}
