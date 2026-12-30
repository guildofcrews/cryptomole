-- Version 2 trade fields, latest method views, and nullable TA extras.
-- Runs after 0003_mock_trading_users.sql. methods and trades must already exist.

ALTER TABLE trades ADD COLUMN IF NOT EXISTS model text;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS reasons jsonb;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS signal_price numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS stop_price numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS target_price numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS stake numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS filled numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS gross numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS best_price numeric;
ALTER TABLE trades ADD COLUMN IF NOT EXISTS worst_price numeric;

-- Latest signal.changed view per method and coin. Replace only when incoming at is later.
CREATE TABLE IF NOT EXISTS method_signals (
  method_id text NOT NULL REFERENCES methods (id),
  slug text NOT NULL,
  symbol text NOT NULL,
  direction text,
  family text,
  timeframe text,
  reasons jsonb,
  price numeric,
  at timestamptz NOT NULL,
  PRIMARY KEY (method_id, slug)
);
