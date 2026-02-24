ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "claimTokenHash" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "claimTokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "payerEmail" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "pdfReadyEmailSentAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Order_claimTokenHash_key" ON "Order"("claimTokenHash");

CREATE TABLE IF NOT EXISTS "StripeEventProcessed" (
  "id" TEXT NOT NULL,
  "stripeEventId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "StripeEventProcessed_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StripeEventProcessed_stripeEventId_key"
  ON "StripeEventProcessed"("stripeEventId");
