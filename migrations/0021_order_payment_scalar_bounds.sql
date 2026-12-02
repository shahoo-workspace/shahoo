-- Issue #82: scalar bounds only; no data correction or cross-row accounting.
-- One atomic statement works inside both existing transactional appliers.
-- Fail immediately if a maintenance window is unavailable; never expose bad rows.
DO $$
BEGIN
  LOCK TABLE orders, order_items, payments, payment_attempts IN ACCESS EXCLUSIVE MODE NOWAIT;
  IF EXISTS (SELECT 1 FROM orders WHERE subtotal_irr < 0 OR discount_irr < 0 OR shipping_irr < 0 OR total_irr < 0) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0021 preflight blocked: order monetary bounds', CONSTRAINT = 'orders_money_nonnegative';
  END IF;
  IF EXISTS (SELECT 1 FROM order_items WHERE quantity <= 0 OR unit_price_irr < 0 OR line_total_irr < 0) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0021 preflight blocked: order-line scalar bounds', CONSTRAINT = 'order_items_scalar_bounds';
  END IF;
  IF EXISTS (SELECT 1 FROM payments WHERE amount_irr < 0) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0021 preflight blocked: payment monetary bounds', CONSTRAINT = 'payments_amount_nonnegative';
  END IF;
  IF EXISTS (SELECT 1 FROM payment_attempts WHERE amount_irr < 0 OR provider_amount_toman < 0 OR verified_amount_irr < 0) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0021 preflight blocked: attempt monetary bounds', CONSTRAINT = 'payment_attempts_money_nonnegative';
  END IF;
  ALTER TABLE orders ADD CONSTRAINT orders_money_nonnegative CHECK (subtotal_irr >= 0 AND discount_irr >= 0 AND shipping_irr >= 0 AND total_irr >= 0) NOT VALID;
  ALTER TABLE order_items ADD CONSTRAINT order_items_quantity_positive CHECK (quantity > 0) NOT VALID;
  ALTER TABLE order_items ADD CONSTRAINT order_items_money_nonnegative CHECK (unit_price_irr >= 0 AND line_total_irr >= 0) NOT VALID;
  ALTER TABLE payments ADD CONSTRAINT payments_amount_nonnegative CHECK (amount_irr >= 0) NOT VALID;
  ALTER TABLE payment_attempts ADD CONSTRAINT payment_attempts_money_nonnegative CHECK (amount_irr >= 0 AND provider_amount_toman >= 0 AND (verified_amount_irr IS NULL OR verified_amount_irr >= 0)) NOT VALID;
  ALTER TABLE orders VALIDATE CONSTRAINT orders_money_nonnegative;
  ALTER TABLE order_items VALIDATE CONSTRAINT order_items_quantity_positive;
  ALTER TABLE order_items VALIDATE CONSTRAINT order_items_money_nonnegative;
  ALTER TABLE payments VALIDATE CONSTRAINT payments_amount_nonnegative;
  ALTER TABLE payment_attempts VALIDATE CONSTRAINT payment_attempts_money_nonnegative;
END $$;
