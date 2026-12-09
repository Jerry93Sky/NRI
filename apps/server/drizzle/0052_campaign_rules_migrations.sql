ALTER TABLE characters ALTER CONSTRAINT characters_campaign_exact_pin_fk DEFERRABLE INITIALLY IMMEDIATE;
--> statement-breakpoint
CREATE TABLE campaign_rules_migrations (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 1),
  receipt jsonb NOT NULL,
  UNIQUE (campaign_id, revision)
);
