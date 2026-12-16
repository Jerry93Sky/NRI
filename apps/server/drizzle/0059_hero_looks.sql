CREATE TABLE character_looks (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  appearance jsonb NOT NULL
);
