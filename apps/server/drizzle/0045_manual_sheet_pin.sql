ALTER TABLE characters ADD COLUMN managed_campaign_pin_id uuid GENERATED ALWAYS AS (
  CASE WHEN package_id = 'everdoor.manual' AND package_version = '1.0.0' AND format_version = 1 AND semantics_version = 1
    AND digest = '1efc8f5c5a81e6c5b42062e2d4aa2563b8e424fc5668bc4a983bcbb25bcec4e9' AND admission_id IS NULL
  THEN NULL ELSE campaign_id END
) STORED;
--> statement-breakpoint
ALTER TABLE characters DROP CONSTRAINT characters_campaign_exact_pin_fk;
--> statement-breakpoint
ALTER TABLE characters ADD CONSTRAINT characters_campaign_exact_pin_fk FOREIGN KEY
  (managed_campaign_pin_id,package_id,package_version,format_version,semantics_version,digest)
  REFERENCES campaign_rules_locks(campaign_id,package_id,package_version,format_version,semantics_version,digest);
