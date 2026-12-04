CREATE TABLE master_materials (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX master_materials_owner_updated_idx ON master_materials(owner_id, updated_at DESC, id);
--> statement-breakpoint
CREATE TABLE master_material_revisions (
  material_id uuid NOT NULL REFERENCES master_materials(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL,
  character_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(material_id, revision)
);
