-- Collector Visit Routes (`visit_route_items`)
-- Ready-made daily visit list assigned to collectors (auto-generated or curated by office staff),
-- with real-time status tracking and automatic collector scope access for assigned stops.

CREATE TABLE IF NOT EXISTS "visit_route_items" (
  "id" TEXT NOT NULL,
  "collector_id" TEXT NOT NULL,
  "route_date" TEXT NOT NULL,
  "client_id" INTEGER NOT NULL,
  "loan_id" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "note" TEXT,
  "outcome_note" TEXT,
  "visited_at" TIMESTAMPTZ(3),
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "visit_route_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "visit_route_items_collector_date_client_key"
  ON "visit_route_items" ("collector_id", "route_date", "client_id");

CREATE INDEX IF NOT EXISTS "visit_route_items_collector_date_order_idx"
  ON "visit_route_items" ("collector_id", "route_date", "sort_order");

CREATE INDEX IF NOT EXISTS "visit_route_items_client_date_idx"
  ON "visit_route_items" ("client_id", "route_date");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backend') THEN
    RETURN;
  END IF;

  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."visit_route_items" TO app_backend;
  ALTER TABLE public."visit_route_items" ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = 'visit_route_items'
      AND p.policyname = 'app_backend_full_access'
  ) THEN
    CREATE POLICY "app_backend_full_access"
      ON public."visit_route_items"
      AS PERMISSIVE
      FOR ALL
      TO app_backend
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;
