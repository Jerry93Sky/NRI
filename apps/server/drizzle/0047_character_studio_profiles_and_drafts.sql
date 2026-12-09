ALTER TABLE character_templates ADD COLUMN archived_at timestamptz;
--> statement-breakpoint
ALTER TABLE character_sheet_profiles ADD COLUMN token_image text;
--> statement-breakpoint
CREATE TABLE character_template_profiles (
  template_id uuid PRIMARY KEY REFERENCES character_templates(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  biography text NOT NULL DEFAULT '',
  portrait text,
  token_image text,
  columns smallint NOT NULL DEFAULT 1 CHECK (columns IN (1, 2))
);
--> statement-breakpoint
CREATE TABLE character_admission_profiles (
  admission_id uuid PRIMARY KEY REFERENCES character_admissions(id) ON DELETE CASCADE,
  biography text NOT NULL,
  portrait text,
  token_image text,
  columns smallint NOT NULL CHECK (columns IN (1, 2))
);
--> statement-breakpoint
CREATE TABLE character_builder_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_template_id uuid REFERENCES character_templates(id) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX character_builder_drafts_owner_active_idx ON character_builder_drafts (owner_user_id, updated_at DESC, id)
  WHERE finished_template_id IS NULL;
