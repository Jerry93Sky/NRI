CREATE TABLE character_level_history (
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 1),
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, revision)
);
