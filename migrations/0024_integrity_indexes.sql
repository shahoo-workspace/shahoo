-- Checklist #8 and #9: foreign-key indexes used by every order view, and
-- database-level guards for the order state machine and stock accounting.
-- Preflight first: the migration refuses to run over rows it would reject,
-- and never rewrites data. Allowed values include every legacy alias the
-- application still renders (see src/server/commerce/pricing.ts).
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events(order_id);
CREATE INDEX IF NOT EXISTS shipping_logs_order_idx ON shipping_logs(order_id);
CREATE INDEX IF NOT EXISTS notifications_order_idx ON notifications(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notifications_customer_idx ON notifications(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cart_items_variant_idx ON cart_items(variant_id);
CREATE INDEX IF NOT EXISTS orders_open_holder_idx ON orders(customer_id, status) WHERE status = 'awaiting_payment';
CREATE INDEX IF NOT EXISTS orders_open_mobile_idx ON orders(mobile, status) WHERE status = 'awaiting_payment';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM orders WHERE status NOT IN ('pending','awaiting_payment','pending_payment','paid','processing','ready_to_ship','shipped','handed_to_carrier','delivered','cancelled','returned','refunded','refund_recorded','partially_refunded','partial_refund_recorded','expired')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0024 preflight blocked: unknown order status', CONSTRAINT = 'orders_status_known';
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE payment_status NOT IN ('unpaid','pending','pending_payment','verified','paid','failed','expired','refund_recorded','partial_refund_recorded','refunded','partially_refunded')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0024 preflight blocked: unknown payment status', CONSTRAINT = 'orders_payment_status_known';
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE stock_state NOT IN ('held','captured','released','restocked')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0024 preflight blocked: unknown stock state', CONSTRAINT = 'orders_stock_state_known';
  END IF;
  IF EXISTS (SELECT 1 FROM inventory WHERE reserved > on_hand) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '0024 preflight blocked: reserved exceeds on hand', CONSTRAINT = 'inventory_reserved_within_on_hand';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_status_known') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_status_known CHECK (status IN ('pending','awaiting_payment','pending_payment','paid','processing','ready_to_ship','shipped','handed_to_carrier','delivered','cancelled','returned','refunded','refund_recorded','partially_refunded','partial_refund_recorded','expired'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_status_known') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_payment_status_known CHECK (payment_status IN ('unpaid','pending','pending_payment','verified','paid','failed','expired','refund_recorded','partial_refund_recorded','refunded','partially_refunded'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_stock_state_known') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_stock_state_known CHECK (stock_state IN ('held','captured','released','restocked'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_reserved_within_on_hand') THEN
    ALTER TABLE inventory ADD CONSTRAINT inventory_reserved_within_on_hand CHECK (reserved <= on_hand);
  END IF;
END $$;
