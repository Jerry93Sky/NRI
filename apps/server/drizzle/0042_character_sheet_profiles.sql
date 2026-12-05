CREATE TABLE character_sheet_profiles (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  biography text NOT NULL DEFAULT '',
  portrait text,
  columns smallint NOT NULL DEFAULT 1 CHECK (columns IN (1, 2))
);
