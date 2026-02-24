-- Add missing order ownership/token fields
ALTER TABLE "Order" ADD COLUMN "claimToken" TEXT;
ALTER TABLE "Order" ADD COLUMN "orderToken" TEXT;
ALTER TABLE "Order" ADD COLUMN "userId" TEXT;

-- Add missing workbook JSON payload storage
ALTER TABLE "Order" ADD COLUMN "workbookJson" JSONB;

-- Indexes for tokens + ownership
CREATE UNIQUE INDEX "Order_claimToken_key" ON "Order"("claimToken");
CREATE UNIQUE INDEX "Order_orderToken_key" ON "Order"("orderToken");
CREATE INDEX "Order_userId_idx" ON "Order"("userId");
