CREATE TYPE "public"."account_class" AS ENUM('asset', 'liability', 'expense', 'income', 'equity');--> statement-breakpoint
CREATE TYPE "public"."account_kind" AS ENUM('bank', 'savings', 'cash', 'card', 'investment', 'loan', 'receivable', 'category', 'system');--> statement-breakpoint
CREATE TYPE "public"."occurrence_status" AS ENUM('pending', 'posted', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."repeat_unit" AS ENUM('week', 'month', 'year');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('draft', 'posted', 'void');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('expense', 'income', 'transfer', 'opening', 'adjustment');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"class" "account_class" NOT NULL,
	"kind" "account_kind" NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"currency" text NOT NULL,
	"system_key" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_id_workspace" UNIQUE("id","workspace_id"),
	CONSTRAINT "account_id_workspace_currency" UNIQUE("id","workspace_id","currency"),
	CONSTRAINT "account_system_key" UNIQUE("workspace_id","system_key","currency"),
	CONSTRAINT "account_currency_code" CHECK ("account"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "card_terms" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"credit_limit" bigint NOT NULL,
	"statement_day" integer,
	"due_day" integer,
	CONSTRAINT "card_days" CHECK ("card_terms"."statement_day" between 1 and 31 and "card_terms"."due_day" between 1 and 31)
);
--> statement-breakpoint
CREATE TABLE "import_batch" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source" text NOT NULL,
	"export_id" text NOT NULL,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_batch_id_workspace" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "import_item" (
	"workspace_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"batch_id" uuid NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	CONSTRAINT "import_item_workspace_id_source_external_id_pk" PRIMARY KEY("workspace_id","source","external_id")
);
--> statement-breakpoint
CREATE TABLE "member" (
	"workspace_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "occurrence" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"due_date" date NOT NULL,
	"status" "occurrence_status" DEFAULT 'pending' NOT NULL,
	"skip_reason" text,
	"transaction_id" uuid,
	"override_amount" bigint,
	"override_date" date,
	"override_account_id" uuid,
	"override_category_id" uuid,
	CONSTRAINT "occurrence_seq" UNIQUE("rule_id","seq"),
	CONSTRAINT "occurrence_transaction" UNIQUE("transaction_id"),
	CONSTRAINT "occurrence_posted_has_transaction" CHECK ("occurrence"."status" <> 'posted' or "occurrence"."transaction_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "posting" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"reconciled_at" timestamp with time zone,
	CONSTRAINT "posting_not_zero" CHECK ("posting"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "recurring_rule" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"count" integer,
	"auto_post" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_rule_id_workspace" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "rule_pause" (
	"workspace_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"from_seq" integer NOT NULL,
	"to_seq" integer,
	CONSTRAINT "rule_pause_rule_id_from_seq_pk" PRIMARY KEY("rule_id","from_seq")
);
--> statement-breakpoint
CREATE TABLE "rule_version" (
	"workspace_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"from_seq" integer NOT NULL,
	"unit" "repeat_unit" NOT NULL,
	"every" integer DEFAULT 1 NOT NULL,
	"anchor" date NOT NULL,
	"day" integer NOT NULL,
	"amount" bigint NOT NULL,
	"account_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "rule_version_rule_id_from_seq_pk" PRIMARY KEY("rule_id","from_seq"),
	CONSTRAINT "rule_version_values" CHECK ("rule_version"."amount" > 0 and "rule_version"."every" > 0 and "rule_version"."day" between 1 and 31 and "rule_version"."from_seq" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tag" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "tag_id_workspace" UNIQUE("id","workspace_id"),
	CONSTRAINT "tag_name" UNIQUE("workspace_id","name")
);
--> statement-breakpoint
CREATE TABLE "transaction" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"status" "transaction_status" DEFAULT 'posted' NOT NULL,
	"local_date" date NOT NULL,
	"occurred_at" timestamp with time zone,
	"description" text NOT NULL,
	"note" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_id_workspace" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "transaction_tag" (
	"workspace_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "transaction_tag_transaction_id_tag_id_pk" PRIMARY KEY("transaction_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "workspace" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"base_currency" text NOT NULL,
	"time_zone" text NOT NULL,
	"locale" text DEFAULT 'es' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_parent_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("parent_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_terms" ADD CONSTRAINT "card_terms_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_terms" ADD CONSTRAINT "card_terms_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_item" ADD CONSTRAINT "import_item_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_item" ADD CONSTRAINT "import_item_batch_id_workspace_id_import_batch_id_workspace_id_fk" FOREIGN KEY ("batch_id","workspace_id") REFERENCES "public"."import_batch"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_rule_id_workspace_id_recurring_rule_id_workspace_id_fk" FOREIGN KEY ("rule_id","workspace_id") REFERENCES "public"."recurring_rule"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_override_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("override_account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_override_category_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("override_category_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_transaction_id_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("transaction_id","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting" ADD CONSTRAINT "posting_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting" ADD CONSTRAINT "posting_transaction_id_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("transaction_id","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posting" ADD CONSTRAINT "posting_account_id_workspace_id_currency_account_id_workspace_id_currency_fk" FOREIGN KEY ("account_id","workspace_id","currency") REFERENCES "public"."account"("id","workspace_id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rule" ADD CONSTRAINT "recurring_rule_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_pause" ADD CONSTRAINT "rule_pause_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_pause" ADD CONSTRAINT "rule_pause_rule_id_workspace_id_recurring_rule_id_workspace_id_fk" FOREIGN KEY ("rule_id","workspace_id") REFERENCES "public"."recurring_rule"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_version" ADD CONSTRAINT "rule_version_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_version" ADD CONSTRAINT "rule_version_rule_id_workspace_id_recurring_rule_id_workspace_id_fk" FOREIGN KEY ("rule_id","workspace_id") REFERENCES "public"."recurring_rule"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_version" ADD CONSTRAINT "rule_version_account_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("account_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_version" ADD CONSTRAINT "rule_version_category_id_workspace_id_account_id_workspace_id_fk" FOREIGN KEY ("category_id","workspace_id") REFERENCES "public"."account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag" ADD CONSTRAINT "tag_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tag" ADD CONSTRAINT "transaction_tag_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tag" ADD CONSTRAINT "transaction_tag_transaction_id_workspace_id_transaction_id_workspace_id_fk" FOREIGN KEY ("transaction_id","workspace_id") REFERENCES "public"."transaction"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tag" ADD CONSTRAINT "transaction_tag_tag_id_workspace_id_tag_id_workspace_id_fk" FOREIGN KEY ("tag_id","workspace_id") REFERENCES "public"."tag"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "posting_by_transaction" ON "posting" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "posting_by_account" ON "posting" USING btree ("workspace_id","account_id");--> statement-breakpoint
CREATE INDEX "transaction_by_date" ON "transaction" USING btree ("workspace_id","local_date");