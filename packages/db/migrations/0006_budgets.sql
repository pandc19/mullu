CREATE TABLE "budget" (
	"workspace_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"from_month" date NOT NULL,
	"amount" bigint,
	CONSTRAINT "budget_category_id_from_month_pk" PRIMARY KEY("category_id","from_month"),
	CONSTRAINT "budget_values" CHECK ("budget"."amount" > 0 and extract(day from "budget"."from_month") = 1)
);
--> statement-breakpoint
ALTER TABLE "budget" ADD CONSTRAINT "budget_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget" ADD CONSTRAINT "budget_category_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("category_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- The same rule as every other tenant table (0001_ledger_rules.sql).
ALTER TABLE budget ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE budget FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON budget USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
