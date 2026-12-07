CREATE TABLE character_advancement_drafts (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  character_revision integer NOT NULL CHECK (character_revision > 0),
  choices jsonb NOT NULL CHECK (jsonb_typeof(choices) = 'object')
);
