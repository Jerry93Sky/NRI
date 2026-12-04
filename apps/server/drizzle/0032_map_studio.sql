CREATE TABLE "map_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" varchar(80) NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "map_publications" (
	"scene_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "map_revisions" (
	"project_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"document" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "map_revisions_project_id_revision_pk" PRIMARY KEY("project_id","revision")
);
--> statement-breakpoint
ALTER TABLE "scenes" ADD COLUMN "projection" varchar(16) DEFAULT 'TOP_DOWN' NOT NULL;--> statement-breakpoint
ALTER TABLE "map_projects" ADD CONSTRAINT "map_projects_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_publications" ADD CONSTRAINT "map_publications_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_publications" ADD CONSTRAINT "map_publications_revision_fk" FOREIGN KEY ("project_id","revision") REFERENCES "public"."map_revisions"("project_id","revision") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_revisions" ADD CONSTRAINT "map_revisions_project_id_map_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."map_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "map_projects_owner_updated_idx" ON "map_projects" USING btree ("owner_id","updated_at");--> statement-breakpoint
CREATE INDEX "map_publications_project_idx" ON "map_publications" USING btree ("project_id","revision");--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_projection_check" CHECK ("scenes"."projection" IN ('TOP_DOWN', 'DIMETRIC'));