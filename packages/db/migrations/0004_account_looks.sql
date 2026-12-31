CREATE TABLE "account_image" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_image_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "account_image_size" CHECK (octet_length("account_image"."data") <= 40960)
);
--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "account_image" ADD CONSTRAINT "account_image_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_image" ADD CONSTRAINT "account_image_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The same rule as every other tenant table (0001_ledger_rules.sql).
ALTER TABLE account_image ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE account_image FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON account_image USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
