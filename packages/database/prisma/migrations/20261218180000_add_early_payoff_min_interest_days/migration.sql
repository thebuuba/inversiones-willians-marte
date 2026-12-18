ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "early_payoff_min_interest_days" INTEGER NOT NULL DEFAULT 15;
