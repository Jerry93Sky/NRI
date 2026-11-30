CREATE TABLE "campaign_rules_locks" (
	"campaign_id" uuid PRIMARY KEY NOT NULL,
	"package_id" varchar(97) NOT NULL,
	"package_version" varchar(32) NOT NULL,
	"format_version" integer NOT NULL,
	"semantics_version" integer NOT NULL,
	"digest" varchar(64) NOT NULL,
	"set_by_user_id" uuid NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_rules_locks_exact_key" UNIQUE("campaign_id","package_id","package_version","format_version","semantics_version","digest"),
	CONSTRAINT "campaign_rules_locks_pin_check" CHECK ("campaign_rules_locks"."revision" > 0 AND "campaign_rules_locks"."format_version" > 0 AND "campaign_rules_locks"."semantics_version" > 0 AND "campaign_rules_locks"."digest" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "character_admissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"applicant_user_id" uuid NOT NULL,
	"origin_template_id" uuid NOT NULL,
	"origin_template_revision" integer NOT NULL,
	"snapshot_name" varchar(80) NOT NULL,
	"form_id" varchar(48) NOT NULL,
	"snapshot_values" jsonb NOT NULL,
	"package_id" varchar(97) NOT NULL,
	"package_version" varchar(32) NOT NULL,
	"format_version" integer NOT NULL,
	"semantics_version" integer NOT NULL,
	"digest" varchar(64) NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_user_id" uuid,
	"decision_reason" varchar(32),
	CONSTRAINT "character_admissions_campaign_id_key" UNIQUE("campaign_id","id"),
	CONSTRAINT "character_admissions_pin_check" CHECK ("character_admissions"."format_version" > 0 AND "character_admissions"."semantics_version" > 0 AND "character_admissions"."digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "character_admissions_state_check" CHECK ("character_admissions"."revision" > 0 AND "character_admissions"."origin_template_revision" > 0 AND length(btrim("character_admissions"."snapshot_name")) > 0 AND jsonb_typeof("character_admissions"."snapshot_values") = 'object'),
	CONSTRAINT "character_admissions_decision_check" CHECK (
    ("character_admissions"."status" = 'PENDING' AND "character_admissions"."decided_at" IS NULL AND "character_admissions"."decided_by_user_id" IS NULL AND "character_admissions"."decision_reason" IS NULL)
    OR ("character_admissions"."decided_at" IS NOT NULL AND "character_admissions"."decided_by_user_id" IS NOT NULL AND "character_admissions"."decision_reason" IS NOT NULL AND
      (("character_admissions"."status" = 'APPROVED' AND "character_admissions"."decision_reason" = 'APPROVED') OR
       ("character_admissions"."status" = 'REJECTED' AND "character_admissions"."decision_reason" = 'REJECTED') OR
       ("character_admissions"."status" = 'CANCELLED' AND "character_admissions"."decision_reason" IN ('APPLICANT_CANCELLED', 'MEMBERSHIP_REVOKED')))))
);
--> statement-breakpoint
CREATE TABLE "character_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"package_id" varchar(97) NOT NULL,
	"package_version" varchar(32) NOT NULL,
	"format_version" integer NOT NULL,
	"semantics_version" integer NOT NULL,
	"digest" varchar(64) NOT NULL,
	"name" varchar(80) NOT NULL,
	"form_id" varchar(48) NOT NULL,
	"values" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_templates_pin_check" CHECK ("character_templates"."format_version" > 0 AND "character_templates"."semantics_version" > 0 AND "character_templates"."digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "character_templates_state_check" CHECK ("character_templates"."revision" > 0 AND length(btrim("character_templates"."name")) > 0 AND jsonb_typeof("character_templates"."values") = 'object')
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"origin_template_id" uuid,
	"admission_id" uuid,
	"kind" varchar(3) NOT NULL,
	"owner_user_id" uuid,
	"package_id" varchar(97) NOT NULL,
	"package_version" varchar(32) NOT NULL,
	"format_version" integer NOT NULL,
	"semantics_version" integer NOT NULL,
	"digest" varchar(64) NOT NULL,
	"name" varchar(80) NOT NULL,
	"form_id" varchar(48) NOT NULL,
	"values" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "characters_admission_id_unique" UNIQUE("admission_id"),
	CONSTRAINT "characters_state_check" CHECK ("characters"."revision" > 0 AND length(btrim("characters"."name")) > 0 AND jsonb_typeof("characters"."values") = 'object'),
	CONSTRAINT "characters_kind_check" CHECK (("characters"."kind" = 'PC' AND "characters"."admission_id" IS NOT NULL AND "characters"."origin_template_id" IS NOT NULL)
    OR ("characters"."kind" = 'NPC' AND "characters"."admission_id" IS NULL AND "characters"."origin_template_id" IS NULL AND "characters"."owner_user_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "campaign_rules_locks" ADD CONSTRAINT "campaign_rules_locks_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_rules_locks" ADD CONSTRAINT "campaign_rules_locks_set_by_user_id_users_id_fk" FOREIGN KEY ("set_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_admissions" ADD CONSTRAINT "character_admissions_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_admissions" ADD CONSTRAINT "character_admissions_applicant_user_id_users_id_fk" FOREIGN KEY ("applicant_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_admissions" ADD CONSTRAINT "character_admissions_origin_template_id_character_templates_id_fk" FOREIGN KEY ("origin_template_id") REFERENCES "public"."character_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_admissions" ADD CONSTRAINT "character_admissions_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_templates" ADD CONSTRAINT "character_templates_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_origin_template_id_character_templates_id_fk" FOREIGN KEY ("origin_template_id") REFERENCES "public"."character_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_campaign_admission_fk" FOREIGN KEY ("campaign_id","admission_id") REFERENCES "public"."character_admissions"("campaign_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_campaign_exact_pin_fk" FOREIGN KEY ("campaign_id","package_id","package_version","format_version","semantics_version","digest") REFERENCES "public"."campaign_rules_locks"("campaign_id","package_id","package_version","format_version","semantics_version","digest") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "character_admissions_pending_idx" ON "character_admissions" USING btree ("campaign_id","applicant_user_id","origin_template_id") WHERE "character_admissions"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "character_admissions_campaign_status_idx" ON "character_admissions" USING btree ("campaign_id","status","id");--> statement-breakpoint
CREATE INDEX "character_admissions_applicant_idx" ON "character_admissions" USING btree ("campaign_id","applicant_user_id","id");--> statement-breakpoint
CREATE INDEX "character_templates_owner_idx" ON "character_templates" USING btree ("owner_user_id","id");--> statement-breakpoint
CREATE INDEX "characters_campaign_idx" ON "characters" USING btree ("campaign_id","id");--> statement-breakpoint
CREATE INDEX "characters_owner_idx" ON "characters" USING btree ("campaign_id","owner_user_id","id");