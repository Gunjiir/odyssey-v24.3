-- Add generation payload JSON fields
ALTER TABLE "Order"
ADD COLUMN "generationInputJson" JSONB,
ADD COLUMN "generationPromptJson" JSONB,
ADD COLUMN "storyJson" JSONB;
