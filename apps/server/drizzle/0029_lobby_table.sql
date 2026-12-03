ALTER TABLE "campaigns" ADD COLUMN "lobby_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "lobby_playing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "lobby_scene_first" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_memberships" ADD COLUMN "lobby_ready" boolean DEFAULT false NOT NULL;