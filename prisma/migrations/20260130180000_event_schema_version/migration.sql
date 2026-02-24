-- Ensure schemaVersion has default and not-null constraint
ALTER TABLE "OnboardingEvent"
  ALTER COLUMN "schemaVersion" SET DEFAULT 1;
ALTER TABLE "OnboardingEvent"
  ALTER COLUMN "schemaVersion" SET NOT NULL;
