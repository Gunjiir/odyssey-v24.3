-- Add image results and assets storage for the two-step pipeline
ALTER TABLE "Order" ADD COLUMN "imageResultsJson" JSONB;
ALTER TABLE "Order" ADD COLUMN "assetsJson" JSONB;
