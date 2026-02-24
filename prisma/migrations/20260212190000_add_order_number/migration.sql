-- Add orderNumber and OrderCounter
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "orderNumber" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_orderNumber_key" ON "Order"("orderNumber");

CREATE TABLE IF NOT EXISTS "OrderCounter" (
  "id" INTEGER PRIMARY KEY DEFAULT 1,
  "nextNumber" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "OrderCounter_id_key" ON "OrderCounter"("id");