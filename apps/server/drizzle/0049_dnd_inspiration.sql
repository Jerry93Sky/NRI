CREATE TABLE dnd_inspiration (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE
);
