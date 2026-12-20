DO $$ BEGIN
  CREATE TYPE "PayrollEntryStatus" AS ENUM ('COLLECTED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "payroll_entries" ADD COLUMN IF NOT EXISTS "entry_status" "PayrollEntryStatus" NOT NULL DEFAULT 'COLLECTED';
ALTER TABLE "payroll_entries" DROP CONSTRAINT IF EXISTS "payroll_entries_amounts_check";
ALTER TABLE "payroll_entries" ADD CONSTRAINT "payroll_entries_amounts_check" CHECK (("entry_status" = 'SKIPPED' AND "withdrawn_amount" = 0 AND "applied_total" = 0 AND "change_amount" = 0) OR ("entry_status" = 'COLLECTED' AND "withdrawn_amount" > 0 AND "applied_total" >= 0 AND "change_amount" >= 0 AND "withdrawn_amount" = "applied_total" + "change_amount"));
