-- Add Image table for per-page image records
CREATE TABLE IF NOT EXISTS "Image" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "pageNumber" INTEGER NOT NULL,
  "imageUrl" TEXT NOT NULL,
  "promptVersion" TEXT,
  "mode" TEXT,
  "status" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Image_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Image_orderId_pageNumber_key" ON "Image"("orderId", "pageNumber");

ALTER TABLE "Image"
ADD CONSTRAINT "Image_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
