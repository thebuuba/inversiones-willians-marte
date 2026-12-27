ALTER TABLE "system_settings"
ADD COLUMN IF NOT EXISTS "encrypted_gemini_api_key" TEXT;

CREATE TABLE IF NOT EXISTS "payroll_voucher_capture_sessions" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "closed_at" TIMESTAMP(3),
    "confirmed_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_voucher_capture_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payroll_voucher_capture_sessions_token_key"
ON "payroll_voucher_capture_sessions"("token");

CREATE INDEX IF NOT EXISTS "payroll_voucher_capture_sessions_run_id_created_at_idx"
ON "payroll_voucher_capture_sessions"("run_id", "created_at");

CREATE INDEX IF NOT EXISTS "payroll_voucher_capture_sessions_created_by_idx"
ON "payroll_voucher_capture_sessions"("created_by");

CREATE INDEX IF NOT EXISTS "payroll_voucher_capture_sessions_expires_at_idx"
ON "payroll_voucher_capture_sessions"("expires_at");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_capture_sessions_run_id_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_capture_sessions"
        ADD CONSTRAINT "payroll_voucher_capture_sessions_run_id_fkey"
        FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_capture_sessions_created_by_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_capture_sessions"
        ADD CONSTRAINT "payroll_voucher_capture_sessions_created_by_fkey"
        FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "payroll_voucher_drafts" (
    "id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "client_id" INTEGER NOT NULL,
    "card_id" TEXT,
    "bank_snapshot" TEXT,
    "last4_snapshot" VARCHAR(4),
    "amount" DECIMAL(14,2) NOT NULL,
    "scan_count" INTEGER NOT NULL DEFAULT 1,
    "updated_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_voucher_drafts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payroll_voucher_drafts_run_id_client_id_key"
ON "payroll_voucher_drafts"("run_id", "client_id");

CREATE INDEX IF NOT EXISTS "payroll_voucher_drafts_run_id_updated_at_idx"
ON "payroll_voucher_drafts"("run_id", "updated_at" DESC);

CREATE INDEX IF NOT EXISTS "payroll_voucher_drafts_client_id_idx"
ON "payroll_voucher_drafts"("client_id");

CREATE INDEX IF NOT EXISTS "payroll_voucher_drafts_card_id_idx"
ON "payroll_voucher_drafts"("card_id");

CREATE INDEX IF NOT EXISTS "payroll_voucher_drafts_updated_by_idx"
ON "payroll_voucher_drafts"("updated_by");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_drafts_run_id_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_drafts"
        ADD CONSTRAINT "payroll_voucher_drafts_run_id_fkey"
        FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_drafts_client_id_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_drafts"
        ADD CONSTRAINT "payroll_voucher_drafts_client_id_fkey"
        FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_drafts_card_id_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_drafts"
        ADD CONSTRAINT "payroll_voucher_drafts_card_id_fkey"
        FOREIGN KEY ("card_id") REFERENCES "client_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'payroll_voucher_drafts_updated_by_fkey'
    ) THEN
        ALTER TABLE "payroll_voucher_drafts"
        ADD CONSTRAINT "payroll_voucher_drafts_updated_by_fkey"
        FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
