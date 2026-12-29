ALTER TABLE "payroll_runs" ADD COLUMN IF NOT EXISTS "period_month" VARCHAR(7);

UPDATE "payroll_runs"
SET "period_month" = to_char("created_at" AT TIME ZONE 'America/Santo_Domingo', 'YYYY-MM')
WHERE "period_month" IS NULL;

CREATE INDEX IF NOT EXISTS "payroll_runs_period_month_idx" ON "payroll_runs"("period_month");
