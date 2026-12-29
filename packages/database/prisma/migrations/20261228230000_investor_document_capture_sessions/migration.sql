-- Support QR document capture sessions for both clients and investors.
ALTER TABLE "document_capture_sessions"
  ALTER COLUMN "client_id" DROP NOT NULL;

ALTER TABLE "document_capture_sessions"
  ADD COLUMN IF NOT EXISTS "investor_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'document_capture_sessions_investor_id_fkey'
  ) THEN
    ALTER TABLE "document_capture_sessions"
      ADD CONSTRAINT "document_capture_sessions_investor_id_fkey"
      FOREIGN KEY ("investor_id") REFERENCES "investors"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "document_capture_sessions_investor_id_created_at_idx"
  ON "document_capture_sessions"("investor_id", "created_at");
