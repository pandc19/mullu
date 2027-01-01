CREATE TABLE "payer" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount" bigint NOT NULL,
	"account_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"since" date NOT NULL,
	"skipped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payer_id_workspace" UNIQUE("id","workspace_id"),
	CONSTRAINT "payer_values" CHECK ("payer"."amount" > 0 and extract(day from "payer"."since") = 1)
);
--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "payer_id" uuid;--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "payer_month" date;--> statement-breakpoint
ALTER TABLE "payer" ADD CONSTRAINT "payer_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payer" ADD CONSTRAINT "payer_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payer" ADD CONSTRAINT "payer_category_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("category_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_payer_id_workspace_id_payer_id_workspace_id_fk" FOREIGN KEY ("payer_id","workspace_id") REFERENCES "public"."payer"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_payer_month" ON "transaction" USING btree ("payer_id","payer_month") WHERE "transaction"."payer_id" is not null and "transaction"."status" = 'posted';--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_payer_values" CHECK (("transaction"."payer_id" is null) = ("transaction"."payer_month" is null) and ("transaction"."payer_id" is null or ("transaction"."type" = 'income' and extract(day from "transaction"."payer_month") = 1)));--> statement-breakpoint
-- The same rule as every other tenant table (0001_ledger_rules.sql).
ALTER TABLE payer ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payer FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON payer USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
