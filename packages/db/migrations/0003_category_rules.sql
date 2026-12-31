-- 1. A signed-in person can see which workspaces they belong to, before one is chosen.
--    Reading only: joining a workspace still needs that workspace to be set.
CREATE POLICY own_membership ON member FOR SELECT
  USING (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint

-- 2. Categories have one level of subcategories, of the same type as their parent.
CREATE FUNCTION check_category_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent account%ROWTYPE;
BEGIN
  IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;
  -- Locked, so the parent can't become a subcategory at the same moment.
  SELECT * INTO parent FROM account WHERE id = NEW.parent_id FOR UPDATE;
  IF NOT FOUND OR parent.parent_id IS NOT NULL OR parent.class <> NEW.class
     OR NEW.parent_id = NEW.id
     OR EXISTS (SELECT 1 FROM account WHERE parent_id = NEW.id) THEN
    RAISE EXCEPTION 'a category can only be inside a main category of the same type'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'category_depth';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER category_depth BEFORE INSERT OR UPDATE OF parent_id, class ON account
  FOR EACH ROW EXECUTE FUNCTION check_category_parent();
