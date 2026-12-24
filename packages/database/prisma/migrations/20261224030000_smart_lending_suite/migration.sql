-- Smart Lending Suite: collateral, cash accounts, cash sessions, payment discounts/geo,
-- user permissions/commissions, client credit controls, loan closing fees/guarantor/write-off,
-- and system whatsapp templates / holidays.

-- 1. Enums (idempotent)
DO $$ BEGIN
  CREATE TYPE "CollateralType" AS ENUM ('VEHICLE', 'PROPERTY', 'APPLIANCE', 'JEWELRY', 'SALARY', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CashAccountType" AS ENUM ('CASH', 'BANK');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CashSessionStatus" AS ENUM ('OPEN', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Alter existing tables (backward-safe nullable/defaulted columns)
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "permissions" JSONB,
  ADD COLUMN IF NOT EXISTS "commission_rate" DECIMAL(5,2);

ALTER TABLE "clients"
  ADD COLUMN IF NOT EXISTS "credit_limit" DECIMAL(14,2),
  ADD COLUMN IF NOT EXISTS "blacklisted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "blacklist_reason" TEXT;

ALTER TABLE "loans"
  ADD COLUMN IF NOT EXISTS "closing_fee_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "closing_fee_rate" DECIMAL(6,2),
  ADD COLUMN IF NOT EXISTS "skip_non_working_days" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "guarantor_name" TEXT,
  ADD COLUMN IF NOT EXISTS "guarantor_identification" TEXT,
  ADD COLUMN IF NOT EXISTS "guarantor_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "guarantor_relation" TEXT,
  ADD COLUMN IF NOT EXISTS "written_off_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "written_off_reason" TEXT;

ALTER TABLE "cash_movements"
  ADD COLUMN IF NOT EXISTS "account_id" TEXT,
  ADD COLUMN IF NOT EXISTS "transfer_group_id" TEXT;

ALTER TABLE "payments"
  ADD COLUMN IF NOT EXISTS "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discount_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "account_id" TEXT,
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;

ALTER TABLE "investor_payments"
  ADD COLUMN IF NOT EXISTS "account_id" TEXT;

ALTER TABLE "system_settings"
  ADD COLUMN IF NOT EXISTS "whatsapp_templates" JSONB,
  ADD COLUMN IF NOT EXISTS "holidays" JSONB;

-- 3. New tables
CREATE TABLE IF NOT EXISTS "loan_collaterals" (
  "id" TEXT NOT NULL,
  "loan_id" TEXT NOT NULL,
  "type" "CollateralType" NOT NULL DEFAULT 'OTHER',
  "description" TEXT NOT NULL,
  "identifier" TEXT,
  "estimated_value" DECIMAL(14,2),
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loan_collaterals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loan_collaterals_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "cash_accounts" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" "CashAccountType" NOT NULL DEFAULT 'CASH',
  "bank_name" TEXT,
  "account_number" TEXT,
  "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "cash_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cash_sessions" (
  "id" TEXT NOT NULL,
  "business_date" TEXT NOT NULL,
  "account_id" TEXT,
  "opened_by" TEXT NOT NULL,
  "closed_by" TEXT,
  "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "expected_balance" DECIMAL(14,2),
  "counted_balance" DECIMAL(14,2),
  "difference" DECIMAL(14,2),
  "denominations" JSONB,
  "status" "CashSessionStatus" NOT NULL DEFAULT 'OPEN',
  "notes" TEXT,
  "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  CONSTRAINT "cash_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_sessions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "cash_sessions_opened_by_fkey" FOREIGN KEY ("opened_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cash_sessions_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- 4. Foreign keys on existing tables (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_account_id_fkey'
  ) THEN
    ALTER TABLE "cash_movements"
      ADD CONSTRAINT "cash_movements_account_id_fkey"
      FOREIGN KEY ("account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_account_id_fkey'
  ) THEN
    ALTER TABLE "payments"
      ADD CONSTRAINT "payments_account_id_fkey"
      FOREIGN KEY ("account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'investor_payments_account_id_fkey'
  ) THEN
    ALTER TABLE "investor_payments"
      ADD CONSTRAINT "investor_payments_account_id_fkey"
      FOREIGN KEY ("account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Indexes (idempotent)
CREATE INDEX IF NOT EXISTS "loan_collaterals_loan_id_created_at_idx" ON "loan_collaterals"("loan_id", "created_at");
CREATE INDEX IF NOT EXISTS "cash_accounts_active_is_default_idx" ON "cash_accounts"("active", "is_default");
CREATE INDEX IF NOT EXISTS "cash_sessions_business_date_status_idx" ON "cash_sessions"("business_date", "status");
CREATE INDEX IF NOT EXISTS "cash_sessions_account_id_business_date_idx" ON "cash_sessions"("account_id", "business_date");
CREATE INDEX IF NOT EXISTS "cash_movements_account_id_movement_date_idx" ON "cash_movements"("account_id", "movement_date" DESC);
CREATE INDEX IF NOT EXISTS "cash_movements_transfer_group_id_idx" ON "cash_movements"("transfer_group_id");
CREATE INDEX IF NOT EXISTS "payments_account_id_idx" ON "payments"("account_id");
CREATE INDEX IF NOT EXISTS "investor_payments_account_id_idx" ON "investor_payments"("account_id");

-- 6. Seed default cash account if none exists
INSERT INTO "cash_accounts" ("id", "name", "type", "opening_balance", "is_default", "active", "created_at", "updated_at")
SELECT '00000000-0000-4000-8000-000000000001', 'Caja principal', 'CASH', 0, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "cash_accounts" WHERE "is_default" = true);

-- 7. Backend-only Data API boundary (RLS)
ALTER TABLE "loan_collaterals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_sessions" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "loan_collaterals", "cash_accounts", "cash_sessions" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "loan_collaterals", "cash_accounts", "cash_sessions" FROM authenticated;
  END IF;
END $$;
