-- Transactional customer SMS (order placed / paid / status / shipment).
-- Rows are written in the same transaction as the business event, then delivered
-- by the maintenance worker. Disabled unless SMS_ORDER_NOTIFICATIONS=1 and a live
-- (or development sandbox) SMS provider is configured. OTP codes never use this table.
CREATE TABLE IF NOT EXISTS sms_outbox (
  id text PRIMARY KEY,
  dedupe_key text NOT NULL,
  event_key text NOT NULL,
  recipient text NOT NULL,
  params jsonb NOT NULL DEFAULT '[]'::jsonb,
  order_id text REFERENCES orders(id) ON DELETE CASCADE,
  customer_id text REFERENCES customers(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token text,
  lease_until timestamptz,
  provider text,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sms_outbox_dedupe_key_unique UNIQUE (dedupe_key),
  CONSTRAINT sms_outbox_state CHECK (state IN ('pending','sending','retry','sent','unknown','dead','skipped')),
  CONSTRAINT sms_outbox_attempts CHECK (attempt_count BETWEEN 0 AND 10),
  CONSTRAINT sms_outbox_recipient CHECK (recipient ~ '^09[0-9]{9}$'),
  CONSTRAINT sms_outbox_lease CHECK (
    (state = 'sending' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR
    (state <> 'sending' AND lease_token IS NULL AND lease_until IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS sms_outbox_ready_idx ON sms_outbox(state, next_attempt_at);
CREATE INDEX IF NOT EXISTS sms_outbox_order_idx ON sms_outbox(order_id);
