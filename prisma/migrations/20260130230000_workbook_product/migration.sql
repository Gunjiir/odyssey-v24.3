-- Add workbook product type and workbook fields
CREATE TYPE "ProductType" AS ENUM ('BOOK', 'WORKBOOK');

ALTER TABLE "Order" ADD COLUMN "productType" "ProductType" NOT NULL DEFAULT 'BOOK';
ALTER TABLE "Order" ADD COLUMN "workbookPlanJson" JSONB;
ALTER TABLE "Order" ADD COLUMN "workbookPromptsJson" JSONB;
ALTER TABLE "Order" ADD COLUMN "workbookImageResultsJson" JSONB;
