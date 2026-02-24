-- Add derived profile and parent options to Order
ALTER TABLE "Order"
ADD COLUMN "derivedProfile" JSONB,
ADD COLUMN "parentOptions" JSONB;
