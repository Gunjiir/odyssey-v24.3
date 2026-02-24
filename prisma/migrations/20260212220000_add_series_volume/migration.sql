-- Add Series and Volume tables for multi-volume continuity
CREATE TABLE IF NOT EXISTS "Series" (
  "id" TEXT PRIMARY KEY,
  "parentUserId" TEXT,
  "childFingerprint" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Volume" (
  "id" TEXT PRIMARY KEY,
  "seriesId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "volumeNumber" INTEGER NOT NULL,
  "canonSummary" TEXT,
  "canonFacts" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "Volume_orderId_key" ON "Volume"("orderId");
CREATE INDEX IF NOT EXISTS "Series_childFingerprint_idx" ON "Series"("childFingerprint");
CREATE INDEX IF NOT EXISTS "Volume_seriesId_volumeNumber_idx" ON "Volume"("seriesId", "volumeNumber");

ALTER TABLE "Volume"
  ADD CONSTRAINT "Volume_seriesId_fkey"
  FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Volume"
  ADD CONSTRAINT "Volume_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
