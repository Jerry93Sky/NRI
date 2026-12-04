CREATE TABLE campaign_adventures (
  campaign_id uuid PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  publication_id uuid NOT NULL,
  adventure_id uuid NOT NULL,
  release_revision integer NOT NULL CHECK (release_revision > 0),
  director_state jsonb NOT NULL CHECK (jsonb_typeof(director_state) = 'object'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
