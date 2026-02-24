-- AlterEnum
ALTER TYPE "AssetKind" ADD VALUE 'qr_code';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "dashboardToken" TEXT;
ALTER TABLE "Order" ADD COLUMN "qrAssetId" TEXT;
ALTER TABLE "Order" ADD COLUMN "qrUrl" TEXT;
ALTER TABLE "Order" ADD COLUMN "bookPdfUrl" TEXT;
ALTER TABLE "Order" ADD COLUMN "workbookPdfUrl" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_dashboardToken_key" ON "Order"("dashboardToken");
