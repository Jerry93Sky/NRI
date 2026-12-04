CREATE TABLE "rule_character_states" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"states" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rule_policies" (
	"campaign_id" uuid PRIMARY KEY NOT NULL,
	"automatic" boolean NOT NULL,
	"difficulty" integer NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rule_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"target_id" uuid,
	"campaign_id" uuid NOT NULL,
	"action_id" varchar(48) NOT NULL,
	"status" varchar(16) NOT NULL,
	"expected_revision" integer NOT NULL,
	"target_revision" integer,
	"record" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ruleset_projects" (
	"imported_from" jsonb,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"package_id" varchar(97) NOT NULL,
	"definition" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_projects_package_id_unique" UNIQUE("package_id")
);
--> statement-breakpoint
CREATE TABLE "ruleset_versions" (
	"project_id" uuid NOT NULL,
	"version" varchar(32) NOT NULL,
	"digest" varchar(64) NOT NULL,
	"definition" jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_versions_project_id_version_pk" PRIMARY KEY("project_id","version")
);
--> statement-breakpoint
ALTER TABLE "rule_character_states" ADD CONSTRAINT "rule_character_states_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_policies" ADD CONSTRAINT "rule_policies_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_runs" ADD CONSTRAINT "rule_runs_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_runs" ADD CONSTRAINT "rule_runs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_runs" ADD CONSTRAINT "rule_runs_target_id_characters_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_runs" ADD CONSTRAINT "rule_runs_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_projects" ADD CONSTRAINT "ruleset_projects_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD CONSTRAINT "ruleset_versions_project_id_ruleset_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."ruleset_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rule_runs_history_idx" ON "rule_runs" USING btree ("campaign_id","character_id","created_at");--> statement-breakpoint
CREATE INDEX "ruleset_projects_owner_idx" ON "ruleset_projects" USING btree ("owner_id","id");--> statement-breakpoint
CREATE FUNCTION prevent_ruleset_version_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Published ruleset versions are immutable';
END $$;--> statement-breakpoint
CREATE TRIGGER immutable_ruleset_version BEFORE UPDATE OR DELETE ON ruleset_versions
FOR EACH ROW EXECUTE FUNCTION prevent_ruleset_version_change();
