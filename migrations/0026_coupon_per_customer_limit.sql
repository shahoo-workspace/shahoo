-- T03: optional per-customer coupon limit. NULL keeps the old behaviour
-- (no per-customer cap). Counted per customer id and per delivery mobile.
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS per_customer_limit integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'coupons_per_customer_limit_range') THEN
    ALTER TABLE coupons ADD CONSTRAINT coupons_per_customer_limit_range
      CHECK (per_customer_limit IS NULL OR per_customer_limit BETWEEN 1 AND 1000);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS orders_coupon_idx ON orders(coupon_id) WHERE coupon_id IS NOT NULL;
