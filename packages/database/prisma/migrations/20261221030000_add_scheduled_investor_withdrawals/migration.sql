ALTER TABLE "investor_investments" ADD COLUMN IF NOT EXISTS "scheduled_withdrawal_date" TIMESTAMP(3);
ALTER TABLE "investor_investments" ADD COLUMN IF NOT EXISTS "scheduled_withdrawal_amount" DECIMAL(65,30);
ALTER TABLE "investor_investments" ADD COLUMN IF NOT EXISTS "scheduled_withdrawal_notes" TEXT;
ALTER TABLE "investor_investments" ADD COLUMN IF NOT EXISTS "scheduled_withdrawal_created_at" TIMESTAMP(3);
ALTER TABLE "investor_investments" ADD COLUMN IF NOT EXISTS "scheduled_withdrawal_created_by" TEXT;

CREATE INDEX IF NOT EXISTS "investor_investments_status_scheduled_withdrawal_date_idx"
  ON "investor_investments"("status", "scheduled_withdrawal_date");
