CREATE TABLE scene_geometry_history (
  scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL,
  user_id uuid NOT NULL,
  revision integer NOT NULL,
  cursor integer NOT NULL,
  entries jsonb NOT NULL,
  PRIMARY KEY (scene_id,user_id),
  CONSTRAINT scene_geometry_history_membership_fk FOREIGN KEY (campaign_id,user_id)
    REFERENCES campaign_memberships(campaign_id,user_id) ON DELETE CASCADE,
  CONSTRAINT scene_geometry_history_cursor_check CHECK (
    revision >= 0 AND cursor BETWEEN 0 AND jsonb_array_length(entries) AND jsonb_array_length(entries) <= 50
  )
);
--> statement-breakpoint
CREATE INDEX scene_geometry_history_membership_idx ON scene_geometry_history(campaign_id,user_id);
