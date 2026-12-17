-- Drop redundant and superseded indexes
DROP INDEX IF EXISTS "client_photo_capture_sessions_token_expires_at_idx";
DROP INDEX IF EXISTS "document_capture_sessions_token_expires_at_idx";
DROP INDEX IF EXISTS "investor_investments_investor_id_idx";
DROP INDEX IF EXISTS "investor_payments_receipt_number_idx";
DROP INDEX IF EXISTS "late_fees_loan_id_idx";
DROP INDEX IF EXISTS "late_fees_schedule_id_idx";

-- Add high-impact composite and lookup indexes
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "client_photo_capture_sessions_expires_at_idx" ON "client_photo_capture_sessions"("expires_at");
CREATE INDEX IF NOT EXISTS "clients_created_by_idx" ON "clients"("created_by");
CREATE INDEX IF NOT EXISTS "clients_identification_idx" ON "clients"("identification");
CREATE INDEX IF NOT EXISTS "clients_phone_idx" ON "clients"("phone");
CREATE INDEX IF NOT EXISTS "document_capture_sessions_expires_at_idx" ON "document_capture_sessions"("expires_at");
CREATE INDEX IF NOT EXISTS "documents_loan_id_idx" ON "documents"("loan_id");
CREATE INDEX IF NOT EXISTS "documents_created_at_idx" ON "documents"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "investor_investment_movements_movement_date_idx" ON "investor_investment_movements"("movement_date");
CREATE INDEX IF NOT EXISTS "investor_investments_investor_id_status_idx" ON "investor_investments"("investor_id", "status");
CREATE INDEX IF NOT EXISTS "investor_investments_status_idx" ON "investor_investments"("status");
CREATE INDEX IF NOT EXISTS "investor_payments_investor_id_payment_date_idx" ON "investor_payments"("investor_id", "payment_date");
CREATE INDEX IF NOT EXISTS "investors_cedula_idx" ON "investors"("cedula");
CREATE INDEX IF NOT EXISTS "late_fees_loan_id_paid_idx" ON "late_fees"("loan_id", "paid");
CREATE INDEX IF NOT EXISTS "loan_capital_movements_effective_date_idx" ON "loan_capital_movements"("effective_date");
CREATE INDEX IF NOT EXISTS "loan_requests_created_by_idx" ON "loan_requests"("created_by");
CREATE INDEX IF NOT EXISTS "loan_requests_client_id_idx" ON "loan_requests"("client_id");
CREATE INDEX IF NOT EXISTS "loans_created_by_idx" ON "loans"("created_by");
CREATE INDEX IF NOT EXISTS "payment_schedule_loan_id_status_due_date_idx" ON "payment_schedule"("loan_id", "status", "due_date");
CREATE INDEX IF NOT EXISTS "portfolios_created_by_idx" ON "portfolios"("created_by");
CREATE INDEX IF NOT EXISTS "tasks_created_by_idx" ON "tasks"("created_by");
