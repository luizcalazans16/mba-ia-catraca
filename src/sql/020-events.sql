-- F02
CREATE TABLE IF NOT EXISTS events (
  id text PRIMARY KEY,
  organizer_id text NOT NULL REFERENCES users(id),
  name text NOT NULL,
  venue text NOT NULL,
  starts_at timestamptz NOT NULL,
  capacity int NOT NULL CHECK (capacity >= 1),
  price_cents int NOT NULL CHECK (price_cents > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
