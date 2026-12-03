CREATE TABLE "scene_exploration" (
	"scene_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"layout_key" varchar(96) NOT NULL,
	"explored" "bytea" NOT NULL,
	CONSTRAINT "scene_exploration_scene_id_user_id_pk" PRIMARY KEY("scene_id","user_id"),
	CONSTRAINT "scene_exploration_mask_size_check" CHECK (octet_length("scene_exploration"."explored") BETWEEN 1 AND 512)
);
--> statement-breakpoint
ALTER TABLE "scene_exploration" ADD CONSTRAINT "scene_exploration_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_exploration" ADD CONSTRAINT "scene_exploration_membership_fk" FOREIGN KEY ("campaign_id","user_id") REFERENCES "public"."campaign_memberships"("campaign_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scene_exploration_membership_idx" ON "scene_exploration" USING btree ("campaign_id","user_id");