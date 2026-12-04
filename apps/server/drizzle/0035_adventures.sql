CREATE TABLE adventure_projects (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  title varchar(100) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX adventure_projects_owner_idx ON adventure_projects(owner_id, updated_at);
--> statement-breakpoint
CREATE TABLE adventure_revisions (
  adventure_id uuid NOT NULL REFERENCES adventure_projects(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (adventure_id, revision)
);
--> statement-breakpoint
CREATE TABLE adventure_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  adventure_id uuid NOT NULL,
  revision integer NOT NULL,
  materials jsonb NOT NULL,
  rules_pin jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (adventure_id, revision),
  FOREIGN KEY (adventure_id, revision) REFERENCES adventure_revisions(adventure_id, revision)
);
