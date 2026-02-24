-- Add image prompts JSON field
ALTER TABLE "Order"
ADD COLUMN "imagePromptsJson" JSONB;
