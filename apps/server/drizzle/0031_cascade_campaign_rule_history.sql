ALTER TABLE "rule_runs" DROP CONSTRAINT "rule_runs_campaign_id_campaigns_id_fk";
--> statement-breakpoint
ALTER TABLE "rule_runs" ADD CONSTRAINT "rule_runs_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;