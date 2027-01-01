CREATE TABLE "share" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"name" text NOT NULL,
	"amount" bigint NOT NULL,
	"paid_by" uuid,
	"dropped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_paid_by" UNIQUE("paid_by"),
	CONSTRAINT "share_amount" CHECK ("share"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "share" ADD CONSTRAINT "share_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share" ADD CONSTRAINT "share_transaction_id_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("transaction_id","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share" ADD CONSTRAINT "share_paid_by_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("paid_by","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_by_transaction" ON "share" USING btree ("transaction_id");--> statement-breakpoint
-- The same rule as every other tenant table (0001_ledger_rules.sql).
ALTER TABLE share ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE share FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON share USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
