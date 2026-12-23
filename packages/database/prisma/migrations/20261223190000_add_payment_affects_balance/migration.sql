ALTER TABLE "payments"
ADD COLUMN IF NOT EXISTS "affects_balance" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "investor_payments"
ADD COLUMN IF NOT EXISTS "affects_balance" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "investor_investment_movements"
ADD COLUMN IF NOT EXISTS "affects_balance" BOOLEAN NOT NULL DEFAULT true;
