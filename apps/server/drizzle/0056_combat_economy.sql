ALTER TABLE initiative_entries
  ADD COLUMN economy jsonb,
  ADD COLUMN economy_revision integer NOT NULL DEFAULT 0 CHECK (economy_revision >= 0);
