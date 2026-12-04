-- Optional operational webhook delivery. Apply only through the approved migration path.
-- Existing internal/customer notifications are unchanged; transport is default-off.
CREATE TABLE IF NOT EXISTS notification_deliveries (
  notification_id text PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE,
  diagnostic_id text NOT NULL REFERENCES ops_diagnostics(id),
  CONSTRAINT notification_deliveries_diagnostic_id_unique UNIQUE(diagnostic_id),
  state text NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token text,
  lease_until timestamptz,
  delivered_at timestamptz,
  last_error_code text,
  CONSTRAINT notification_delivery_state CHECK (state IN ('pending','sending','retry','delivered','dead','cancelled')),
  CONSTRAINT notification_delivery_attempts CHECK (attempt_count BETWEEN 0 AND 5),
  CONSTRAINT notification_delivery_lease CHECK (
    (state = 'sending' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR
    (state <> 'sending' AND lease_token IS NULL AND lease_until IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS notification_deliveries_ready_idx ON notification_deliveries(state,next_attempt_at);
CREATE INDEX IF NOT EXISTS notification_deliveries_lease_idx ON notification_deliveries(lease_until) WHERE state='sending';
