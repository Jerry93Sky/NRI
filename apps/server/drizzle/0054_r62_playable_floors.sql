CREATE TABLE scene_building_levels (
  scene_id uuid PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
  root_scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  building_level_id uuid NOT NULL,
  UNIQUE (root_scene_id, building_level_id),
  CHECK (scene_id <> root_scene_id)
);
--> statement-breakpoint
CREATE TABLE scene_stair_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  root_scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  from_scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  to_scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  from_x double precision NOT NULL,
  from_y double precision NOT NULL,
  to_x double precision NOT NULL,
  to_y double precision NOT NULL,
  radius double precision NOT NULL CHECK (radius BETWEEN 8 AND 128),
  direction varchar(4) NOT NULL CHECK (direction IN ('BOTH', 'UP', 'DOWN')),
  open boolean NOT NULL,
  CHECK (from_scene_id <> to_scene_id)
);
--> statement-breakpoint
CREATE INDEX scene_stair_from_idx ON scene_stair_connections(from_scene_id);
--> statement-breakpoint
CREATE INDEX scene_stair_to_idx ON scene_stair_connections(to_scene_id);
--> statement-breakpoint
CREATE TABLE scene_level_viewers (
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scene_id uuid NOT NULL REFERENCES scene_building_levels(scene_id) ON DELETE CASCADE,
  token_id uuid NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, user_id)
);
