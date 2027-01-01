CREATE TABLE "goal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target" bigint NOT NULL,
	"account_id" uuid NOT NULL,
	"by_month" date,
	"position" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_values" CHECK ("goal"."target" > 0 and ("goal"."by_month" is null or extract(day from "goal"."by_month") = 1))
);
--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- The same rule as every other tenant table (0001_ledger_rules.sql).
ALTER TABLE goal ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE goal FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON goal USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
