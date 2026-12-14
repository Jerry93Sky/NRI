CREATE TABLE token_stealth (
  token_id uuid PRIMARY KEY REFERENCES tokens(id) ON DELETE CASCADE,
  scene_id uuid NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  data jsonb NOT NULL
);
CREATE INDEX token_stealth_scene_idx ON token_stealth(scene_id);
