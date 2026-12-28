-- Mach webhook receiver.
-- webhook_events deduplicates CloudEvent ids. Retain rows for 45 days;
-- a later job can prune on received_at. This migration does not prune.

CREATE TABLE IF NOT EXISTS methods (
  id text PRIMARY KEY,
  mach_flow_id text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  subscription_model text NOT NULL,
  visible boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS method_coins (
  method_id text NOT NULL REFERENCES methods (id),
  slug text NOT NULL,
  symbol text NOT NULL,
  venue text NOT NULL,
  group_no integer,
  visible boolean NOT NULL DEFAULT false,
  status text,
  liquidity text,
  status_checked_at timestamptz,
  PRIMARY KEY (method_id, slug),
  CONSTRAINT method_coins_method_id_symbol_unique UNIQUE (method_id, symbol)
);

CREATE TABLE IF NOT EXISTS method_subscriptions (
  mach_subscription_id integer PRIMARY KEY,
  method_id text NOT NULL REFERENCES methods (id),
  external_ref text NOT NULL UNIQUE,
  settings jsonb NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trades (
  mach_subscription_id integer NOT NULL,
  trade_id text NOT NULL,
  method_id text NOT NULL REFERENCES methods (id),
  slug text NOT NULL,
  symbol text NOT NULL,
  venue text NOT NULL,
  base_asset text NOT NULL,
  quote_asset text NOT NULL,
  side text NOT NULL,
  status text NOT NULL,
  entry_time timestamptz NOT NULL,
  entry_price numeric NOT NULL,
  exit_time timestamptz,
  exit_price numeric,
  exit_reason text,
  net numeric,
  booked_net numeric,
  result text,
  fee_rate numeric,
  hold_minutes numeric,
  fill_quality text,
  revision integer NOT NULL DEFAULT 0,
  void_reason text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mach_subscription_id, trade_id)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_events_received_at_idx ON webhook_events (received_at);

COMMENT ON TABLE webhook_events IS 'Dedup ledger for Mach CloudEvent ids. Retain for 45 days.';
COMMENT ON COLUMN trades.booked_net IS 'Flow-specific booked result stored beside net when the event includes bookedNet.';
