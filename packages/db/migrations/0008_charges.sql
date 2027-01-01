ALTER TABLE "occurrence" ADD COLUMN "override_charges" jsonb;--> statement-breakpoint
ALTER TABLE "posting" ADD COLUMN "charge" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "posting" ADD COLUMN "rate" integer;--> statement-breakpoint
ALTER TABLE "rule_version" ADD COLUMN "charges" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "posting" ADD CONSTRAINT "posting_rate" CHECK ("posting"."rate" is null or ("posting"."charge" and "posting"."rate" between 1 and 10000));