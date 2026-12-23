CREATE TABLE IF NOT EXISTS scheduled_push (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event text NOT NULL,
  sent_on date NOT NULL,
  PRIMARY KEY (user_id, event)
);

ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS notifications jsonb;
