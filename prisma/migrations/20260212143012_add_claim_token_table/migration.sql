CREATE TABLE IF NOT EXISTS "ClaimToken" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "ClaimToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClaimToken_tokenHash_key" ON "ClaimToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "ClaimToken_orderId_idx" ON "ClaimToken"("orderId");

ALTER TABLE "ClaimToken"
  ADD CONSTRAINT "ClaimToken_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
