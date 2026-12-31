CREATE TABLE IF NOT EXISTS merchant_rules (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key text NOT NULL,
  display_name text,
  category_id integer REFERENCES categories(id) ON DELETE SET NULL,
  suggested_category text,
  subscription text CHECK (subscription IN ('suggested', 'yes', 'no')),
  reviewed_at timestamp,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS merchant_rules_user_key_unique ON merchant_rules (user_id, key);

ALTER TABLE merchant_rules ADD COLUMN IF NOT EXISTS allow_mixed boolean NOT NULL DEFAULT false;

ALTER TABLE expenses ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS is_subscription boolean NOT NULL DEFAULT false;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS subscriptions_in_total boolean NOT NULL DEFAULT true;
