ALTER TABLE "system_settings" ALTER COLUMN "grace_days" SET DEFAULT 7;
UPDATE "system_settings" SET "grace_days" = 7 WHERE "id" = 1 AND "grace_days" = 5;
