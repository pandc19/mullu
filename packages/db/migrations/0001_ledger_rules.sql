-- 1. Every transaction has at least two postings that add up to zero per currency.
--    Checked at commit, so postings can be written one by one.
CREATE FUNCTION check_transaction_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  targets uuid[];
BEGIN
  IF TG_TABLE_NAME = 'transaction' THEN
    targets := ARRAY[NEW.id];
  ELSIF TG_OP = 'INSERT' THEN
    targets := ARRAY[NEW.transaction_id];
  ELSIF TG_OP = 'DELETE' THEN
    targets := ARRAY[OLD.transaction_id];
  ELSE
    targets := ARRAY[OLD.transaction_id, NEW.transaction_id];
  END IF;

  FOREACH target IN ARRAY targets LOOP
    IF NOT EXISTS (SELECT 1 FROM "transaction" WHERE id = target) THEN
      -- Deleting a whole transaction is fine. Otherwise the row is hidden because the
      -- workspace changed before commit, and the check must not be skipped.
      IF TG_OP = 'DELETE' THEN CONTINUE; END IF;
      IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'transaction'
         AND current_setting('app.workspace_id', true) = NEW.workspace_id::text THEN
        CONTINUE; -- inserted and deleted in the same database transaction
      END IF;
      RAISE EXCEPTION 'transaction % cannot be checked in this workspace', target;
    END IF;
    IF (SELECT count(*) FROM posting WHERE transaction_id = target) < 2 THEN
      RAISE EXCEPTION 'transaction % needs at least two postings', target
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM posting WHERE transaction_id = target
               GROUP BY currency HAVING sum(amount) <> 0) THEN
      RAISE EXCEPTION 'postings of transaction % do not add up to zero', target
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER posting_balanced
  AFTER INSERT OR UPDATE OR DELETE ON posting
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_transaction_balanced();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER transaction_balanced
  AFTER INSERT ON "transaction"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_transaction_balanced();
--> statement-breakpoint

-- 2. Row-level security. FORCE matters: the app's role owns these tables, and owners
--    skip policies by default. Without a workspace set, nothing is visible.
CREATE FUNCTION current_workspace() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;
--> statement-breakpoint
ALTER TABLE workspace ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspace FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant ON workspace USING (id = current_workspace()) WITH CHECK (id = current_workspace());
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'workspace_id' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (workspace_id = current_workspace()) WITH CHECK (workspace_id = current_workspace())', t);
  END LOOP;
END $$;
