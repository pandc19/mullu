ALTER TYPE "public"."transaction_type" ADD VALUE 'deferral';--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'installment';--> statement-breakpoint
CREATE TABLE "installment_plan" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"count" integer NOT NULL,
	"monthly" bigint,
	"first_month" date NOT NULL,
	"category_id" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installment_plan_id_workspace" UNIQUE("id","workspace_id"),
	CONSTRAINT "installment_plan_values" CHECK ("installment_plan"."count" between 2 and 120 and ("installment_plan"."monthly" is null or "installment_plan"."monthly" > 0) and extract(day from "installment_plan"."first_month") = 1)
);
--> statement-breakpoint
CREATE TABLE "installment_purchase" (
	"workspace_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	CONSTRAINT "installment_purchase_plan_id_transaction_id_pk" PRIMARY KEY("plan_id","transaction_id")
);
--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "plan_seq" integer;--> statement-breakpoint
ALTER TABLE "installment_plan" ADD CONSTRAINT "installment_plan_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plan" ADD CONSTRAINT "installment_plan_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_plan" ADD CONSTRAINT "installment_plan_category_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("category_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_purchase" ADD CONSTRAINT "installment_purchase_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_purchase" ADD CONSTRAINT "installment_purchase_plan_id_workspace_id_installment_plan_id_workspace_id_fk" FOREIGN KEY ("plan_id","workspace_id") REFERENCES "public"."installment_plan"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_purchase" ADD CONSTRAINT "installment_purchase_transaction_id_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("transaction_id","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "installment_purchase_by_transaction" ON "installment_purchase" USING btree ("transaction_id");--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_plan_id_workspace_id_installment_plan_id_workspace_id_fk" FOREIGN KEY ("plan_id","workspace_id") REFERENCES "public"."installment_plan"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_plan_month" ON "transaction" USING btree ("plan_id","plan_seq") WHERE "transaction"."plan_seq" is not null;--> statement-breakpoint
ALTER TABLE installment_plan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE installment_plan FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON installment_plan USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
--> statement-breakpoint
ALTER TABLE installment_purchase ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE installment_purchase FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON installment_purchase USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace());
