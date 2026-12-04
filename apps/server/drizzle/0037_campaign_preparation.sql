ALTER TABLE campaign_adventures
  ALTER COLUMN publication_id DROP NOT NULL,
  ALTER COLUMN adventure_id DROP NOT NULL,
  ALTER COLUMN release_revision DROP NOT NULL,
  ADD CONSTRAINT campaign_adventures_release_complete CHECK (
    num_nonnulls(publication_id, adventure_id, release_revision) IN (0, 3)
  );
