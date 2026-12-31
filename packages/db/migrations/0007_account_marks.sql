ALTER TABLE "account" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "in_total" boolean;--> statement-breakpoint
CREATE UNIQUE INDEX "account_one_default" ON "account" USING btree ("workspace_id") WHERE "account"."is_default";