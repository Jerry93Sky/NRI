CREATE TABLE item_definitions (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  document jsonb NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  favorite boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  sample_key varchar(120),
  UNIQUE (owner_id, sample_key)
);
--> statement-breakpoint
CREATE INDEX item_definitions_owner ON item_definitions(owner_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE item_revisions (
  definition_id uuid NOT NULL REFERENCES item_definitions(id),
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(definition_id,revision)
);
--> statement-breakpoint
ALTER TABLE item_instances ADD FOREIGN KEY (definition_id,definition_revision)
  REFERENCES item_revisions(definition_id,revision);
