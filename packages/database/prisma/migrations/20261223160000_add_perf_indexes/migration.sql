-- Add high-impact lookup and partial indexes (idempotent)
CREATE INDEX IF NOT EXISTS "payments_created_at_idx" ON "payments"("created_at");
CREATE INDEX IF NOT EXISTS "loans_status_balance_idx" ON "loans"("status", "balance");
CREATE INDEX IF NOT EXISTS "payment_schedule_unpaid_loan_due_idx" ON "payment_schedule"("loan_id", "due_date") WHERE "status" NOT IN ('PAID', 'CANCELLED');
