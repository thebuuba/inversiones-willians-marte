-- Create offline sync & idempotency tables
CREATE TABLE IF NOT EXISTS "sync_idempotency_keys" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_idempotency_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "sync_idempotency_keys_key_key" ON "sync_idempotency_keys"("key");
CREATE INDEX IF NOT EXISTS "sync_idempotency_keys_created_at_idx" ON "sync_idempotency_keys"("created_at");

CREATE TABLE IF NOT EXISTS "desktop_sync_config" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "cloud_api_url" TEXT,
    "cloud_username" TEXT,
    "cloud_refresh_token" TEXT,
    "cloud_access_token" TEXT,
    "cloud_token_expires_at" TIMESTAMP(3),
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "last_synced_at" TIMESTAMP(3),
    "last_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desktop_sync_config_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "desktop_sync_outbox" (
    "id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "query_string" TEXT NOT NULL DEFAULT '',
    "body_json" JSONB,
    "content_type" TEXT,
    "file_storage_key" TEXT,
    "file_field_name" TEXT,
    "file_name" TEXT,
    "file_mime_type" TEXT,
    "local_entity_type" TEXT,
    "local_entity_id" TEXT,
    "remote_entity_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "synced_at" TIMESTAMP(3),

    CONSTRAINT "desktop_sync_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "desktop_sync_outbox_idempotency_key_key" ON "desktop_sync_outbox"("idempotency_key");
CREATE INDEX IF NOT EXISTS "desktop_sync_outbox_status_created_at_idx" ON "desktop_sync_outbox"("status", "created_at");

-- Enable Row Level Security and explicit app_backend policies (Supabase security invariant)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['sync_idempotency_keys', 'desktop_sync_config', 'desktop_sync_outbox'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM authenticated', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backend') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO app_backend', tbl);
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = tbl AND policyname = 'app_backend_full_access'
      ) THEN
        EXECUTE format('CREATE POLICY app_backend_full_access ON %I TO app_backend USING (true) WITH CHECK (true)', tbl);
      END IF;
    END IF;
  END LOOP;
END $$;
