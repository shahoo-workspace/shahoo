/** Mirrors payment_attempts_one_active_order_idx (migration 0015): an attempt in
 * one of these states may still turn into money, so the order must not be cancelled. */
export const ACTIVE_PAYMENT_ATTEMPT_STATES = [
  "initiated",
  "redirect_pending",
  "provider_outcome_unknown",
  "provider_verified",
  "local_settlement_pending",
  "settling",
  "manual_review",
] as const;

export const PAYMENT_IN_FLIGHT_MESSAGE =
  "برای این سفارش یک پرداخت آنلاین در جریان یا در انتظار بررسی است. ابتدا وضعیت آن را در «بازیابی پرداخت» روشن کنید.";
