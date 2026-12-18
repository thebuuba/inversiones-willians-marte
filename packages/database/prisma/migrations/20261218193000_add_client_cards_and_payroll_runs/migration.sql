-- Only the last four digits are persisted. Never add card credentials here.
DO $$ BEGIN
  CREATE TYPE "PayrollRunStatus" AS ENUM ('OPEN', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PayrollChangeStatus" AS ENUM ('NONE', 'PENDING', 'DELIVERED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "payroll_day" TEXT;

CREATE TABLE IF NOT EXISTS "client_cards" (
  "id" TEXT NOT NULL,
  "client_id" INTEGER NOT NULL,
  "bank" TEXT NOT NULL,
  "last4" VARCHAR(4) NOT NULL,
  "label" TEXT,
  "in_custody" BOOLEAN NOT NULL DEFAULT true,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "client_cards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "client_cards_last4_check" CHECK ("last4" ~ '^[0-9]{4}$'),
  CONSTRAINT "client_cards_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "client_cards_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "payroll_runs" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "cut_day" INTEGER,
  "portfolio_id" TEXT,
  "status" "PayrollRunStatus" NOT NULL DEFAULT 'OPEN',
  "notes" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_runs_portfolio_id_fkey" FOREIGN KEY ("portfolio_id") REFERENCES "portfolios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "payroll_runs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "payroll_entries" (
  "id" TEXT NOT NULL,
  "run_id" TEXT NOT NULL,
  "client_id" INTEGER NOT NULL,
  "card_id" TEXT,
  "bank_snapshot" TEXT,
  "card_last4_snapshot" VARCHAR(4),
  "withdrawn_amount" DECIMAL(14,2) NOT NULL,
  "applied_total" DECIMAL(14,2) NOT NULL,
  "change_amount" DECIMAL(14,2) NOT NULL,
  "change_status" "PayrollChangeStatus" NOT NULL DEFAULT 'NONE',
  "withdrawn_date" TIMESTAMP(3) NOT NULL,
  "delivered_at" TIMESTAMP(3),
  "delivered_by" TEXT,
  "cash_in_movement_id" TEXT,
  "cash_out_movement_id" TEXT,
  "payment_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "notes" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payroll_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payroll_entries_card_last4_snapshot_check" CHECK ("card_last4_snapshot" IS NULL OR "card_last4_snapshot" ~ '^[0-9]{4}$'),
  CONSTRAINT "payroll_entries_amounts_check" CHECK (
    "withdrawn_amount" > 0 AND "applied_total" >= 0 AND "change_amount" >= 0
    AND "withdrawn_amount" = "applied_total" + "change_amount"
  ),
  CONSTRAINT "payroll_entries_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "payroll_entries_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "payroll_entries_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "client_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "payroll_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "payroll_entries_delivered_by_fkey" FOREIGN KEY ("delivered_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "client_cards_client_id_active_idx" ON "client_cards"("client_id", "active");
CREATE INDEX IF NOT EXISTS "client_cards_last4_idx" ON "client_cards"("last4");
CREATE INDEX IF NOT EXISTS "payroll_runs_status_created_at_idx" ON "payroll_runs"("status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "payroll_runs_portfolio_id_idx" ON "payroll_runs"("portfolio_id");
CREATE INDEX IF NOT EXISTS "payroll_entries_run_id_created_at_idx" ON "payroll_entries"("run_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "payroll_entries_client_id_created_at_idx" ON "payroll_entries"("client_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "payroll_entries_change_status_withdrawn_date_idx" ON "payroll_entries"("change_status", "withdrawn_date" DESC);

-- Keep the same backend-only Data API boundary as the existing financial tables.
ALTER TABLE "client_cards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_entries" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "client_cards", "payroll_runs", "payroll_entries" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "client_cards", "payroll_runs", "payroll_entries" FROM authenticated;
  END IF;
END $$;
