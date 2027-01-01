-- Remote Print Bridge tables (`print_bridges` and `print_jobs`)
-- Enables iPhone, Android, and Web clients to send receipts/documents directly
-- to an office Windows/macOS Desktop app running as a silent print server.

CREATE TABLE IF NOT EXISTS "print_bridges" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "receipt_printer" TEXT,
  "document_printer" TEXT,
  "user_id" TEXT NOT NULL,
  "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "print_bridges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "print_jobs" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'RECEIPT_THERMAL',
  "html" TEXT NOT NULL,
  "source_device" TEXT NOT NULL DEFAULT 'IOS',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "bridge_id" TEXT,
  "printer_name" TEXT,
  "error_message" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimed_at" TIMESTAMPTZ(3),
  "printed_at" TIMESTAMPTZ(3),
  CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "print_bridges_last_seen_at_idx"
  ON "print_bridges" ("last_seen_at" DESC);

CREATE INDEX IF NOT EXISTS "print_jobs_status_created_at_idx"
  ON "print_jobs" ("status", "created_at");

CREATE INDEX IF NOT EXISTS "print_jobs_pending_created_at_idx"
  ON "print_jobs" ("created_at" ASC)
  WHERE "status" = 'PENDING';

CREATE INDEX IF NOT EXISTS "print_jobs_created_by_created_at_idx"
  ON "print_jobs" ("created_by", "created_at" DESC);

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backend') THEN
    RETURN;
  END IF;

  FOREACH tbl IN ARRAY ARRAY['print_bridges', 'print_jobs']
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO app_backend', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = tbl
        AND p.policyname = 'app_backend_full_access'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "app_backend_full_access" ON public.%I AS PERMISSIVE FOR ALL TO app_backend USING (true) WITH CHECK (true)',
        tbl
      );
    END IF;
  END LOOP;
END
$$;
