ALTER TABLE "portfolios"
ADD COLUMN IF NOT EXISTS "default_payment_method" TEXT;

UPDATE "portfolios"
SET "default_payment_method" = 'Tarjeta de crédito'
WHERE "default_payment_method" IS NULL
  AND lower("name") NOT LIKE '%sin tarjeta%'
  AND lower("name") ~ '(cobros?\s*25|con\s+tarjetas?|tarjetas?)';
