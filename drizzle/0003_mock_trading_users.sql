-- Mock trading accounts and user strategies.
-- Runs after 0002_mach_receiver.sql. methods must already exist.

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub text NOT NULL UNIQUE,
  email text NOT NULL,
  name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  method_id text NOT NULL REFERENCES methods (id),
  name text NOT NULL,
  mach_subscription_id integer,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz
);

CREATE INDEX IF NOT EXISTS strategies_user_id_status_idx ON strategies (user_id, status);

CREATE TABLE IF NOT EXISTS strategy_coins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id uuid NOT NULL REFERENCES strategies (id) ON DELETE CASCADE,
  slug text NOT NULL,
  added_at timestamptz NOT NULL,
  removed_at timestamptz
);

CREATE INDEX IF NOT EXISTS strategy_coins_strategy_id_slug_idx ON strategy_coins (strategy_id, slug);
