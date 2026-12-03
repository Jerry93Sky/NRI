ALTER TABLE "scene_geometry" ADD COLUMN "background_map_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "vision_radius" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_vision_radius_check" CHECK ("tokens"."vision_radius" BETWEEN 0 AND 64);
