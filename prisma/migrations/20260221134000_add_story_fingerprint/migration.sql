CREATE TABLE IF NOT EXISTS "StoryFingerprint" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "fingerprintHash" TEXT NOT NULL,
  "meta" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoryFingerprint_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StoryFingerprint_orderId_idx" ON "StoryFingerprint"("orderId");
CREATE INDEX IF NOT EXISTS "StoryFingerprint_createdAt_idx" ON "StoryFingerprint"("createdAt");
CREATE INDEX IF NOT EXISTS "StoryFingerprint_fingerprintHash_idx" ON "StoryFingerprint"("fingerprintHash");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'StoryFingerprint_orderId_fkey'
  ) THEN
    ALTER TABLE "StoryFingerprint"
    ADD CONSTRAINT "StoryFingerprint_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
