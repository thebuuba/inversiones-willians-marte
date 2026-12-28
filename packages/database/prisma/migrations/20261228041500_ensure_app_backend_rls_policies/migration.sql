-- Ensure the dedicated Cloudflare Hyperdrive / Supabase runtime role `app_backend`
-- has table/sequence grants and permissive RLS policies on every public application table.
-- Safe no-op in local, CI, and desktop Postgres instances where `app_backend` does not exist.
DO $$
DECLARE
  tbl RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backend') THEN
    RETURN;
  END IF;

  GRANT USAGE ON SCHEMA public TO app_backend;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_backend;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_backend;

  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_backend;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO app_backend;

  FOR tbl IN
    SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname <> '_prisma_migrations'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl.table_name);
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = tbl.table_name
        AND p.policyname = 'app_backend_full_access'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "app_backend_full_access" ON public.%I AS PERMISSIVE FOR ALL TO app_backend USING (true) WITH CHECK (true)',
        tbl.table_name
      );
    END IF;
  END LOOP;
END
$$;
