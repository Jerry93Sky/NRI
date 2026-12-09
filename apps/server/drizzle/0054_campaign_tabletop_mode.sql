ALTER TABLE "campaigns" ADD COLUMN "tabletop_mode" varchar(8);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_tabletop_mode_check"
  CHECK ("tabletop_mode" IN ('SIMPLE', 'DYNAMIC'));
