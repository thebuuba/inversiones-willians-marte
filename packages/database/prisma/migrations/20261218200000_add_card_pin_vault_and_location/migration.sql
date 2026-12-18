ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "card_pin_vault_hash" TEXT;
ALTER TABLE "client_cards" ADD COLUMN IF NOT EXISTS "storage_location" TEXT;
ALTER TABLE "client_cards" ADD COLUMN IF NOT EXISTS "encrypted_pin" TEXT;
