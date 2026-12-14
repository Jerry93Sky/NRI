CREATE TABLE scene_environment (
  scene_id uuid PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL
);
