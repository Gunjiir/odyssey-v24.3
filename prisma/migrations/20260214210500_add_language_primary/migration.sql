-- Add languagePrimary to Order
ALTER TABLE "Order" ADD COLUMN "languagePrimary" TEXT NOT NULL DEFAULT 'fr';
