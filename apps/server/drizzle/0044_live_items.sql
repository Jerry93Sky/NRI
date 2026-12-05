ALTER TABLE item_definitions ADD COLUMN campaign_id uuid REFERENCES campaigns(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE item_revisions DROP CONSTRAINT item_revisions_definition_id_fkey;
--> statement-breakpoint
ALTER TABLE item_revisions ADD FOREIGN KEY (definition_id) REFERENCES item_definitions(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX item_definitions_campaign ON item_definitions(campaign_id) WHERE campaign_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE characters DROP CONSTRAINT characters_kind_check;
--> statement-breakpoint
ALTER TABLE characters ADD CONSTRAINT characters_kind_check CHECK (
  (kind = 'PC' AND ((admission_id IS NOT NULL AND origin_template_id IS NOT NULL)
    OR (package_id = 'everdoor.manual' AND admission_id IS NULL AND origin_template_id IS NULL)))
  OR (kind = 'NPC' AND admission_id IS NULL AND origin_template_id IS NULL AND owner_user_id IS NULL)
);
--> statement-breakpoint
ALTER TABLE tokens ADD COLUMN manual_character boolean NOT NULL DEFAULT false;
