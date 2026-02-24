-- Add schemaVersion to OnboardingSession
ALTER TABLE "OnboardingSession"
  ADD COLUMN "schemaVersion" INTEGER NOT NULL DEFAULT 1;
