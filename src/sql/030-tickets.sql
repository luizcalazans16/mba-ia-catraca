-- F03
CREATE TABLE IF NOT EXISTS tickets (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id),
  user_id text REFERENCES users(id),
  buyer_email text NOT NULL,
  code char(8) NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in boolean NOT NULL DEFAULT false,
  price_cents int NOT NULL,
  gateway_result text NOT NULL CHECK (gateway_result IN ('confirmed', 'declined')),
  gateway_due_at timestamptz NOT NULL,
  channel text NOT NULL CHECK (channel IN ('web', 'partner')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_event_status ON tickets (event_id, status);
