-- Align OrderStatus enum to DRAFT|PAID|QUEUED|RUNNING|DONE|ERROR
CREATE TYPE "OrderStatus_new" AS ENUM ('DRAFT','PAID','QUEUED','RUNNING','DONE','ERROR');
ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus_new"
  USING (
    CASE
      WHEN "status"::text = 'PENDING' THEN 'DRAFT'
      WHEN "status"::text = 'FAILED' THEN 'ERROR'
      ELSE "status"::text
    END
  )::"OrderStatus_new";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "OrderStatus";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";

-- Align ProductType enum to BOOK|WORKBOOK|PACK
CREATE TYPE "ProductType_new" AS ENUM ('BOOK','WORKBOOK','PACK');
ALTER TABLE "Order" ALTER COLUMN "productType" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "productType" TYPE "ProductType_new"
  USING "productType"::text::"ProductType_new";
ALTER TABLE "GenerationRun" ALTER COLUMN "productType" TYPE "ProductType_new"
  USING "productType"::text::"ProductType_new";
DROP TYPE "ProductType";
ALTER TYPE "ProductType_new" RENAME TO "ProductType";

-- Add Freeze Spec fields
ALTER TABLE "Order" ADD COLUMN "imageDirectivesJson" JSONB;
ALTER TABLE "Order" ADD COLUMN "workbookCorrectionsJson" JSONB;
ALTER TABLE "Order" ADD COLUMN "packPdfUrl" TEXT;
ALTER TABLE "Order" ADD COLUMN "trackingUrl" TEXT;
ALTER TABLE "Order" ADD COLUMN "progressSteps" JSONB;
