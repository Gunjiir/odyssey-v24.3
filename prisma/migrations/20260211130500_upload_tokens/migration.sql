ALTER TABLE "OnboardingSession"
ADD COLUMN "uploadToken" TEXT,
ADD COLUMN "uploadTokenExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "OnboardingSession_uploadToken_key" ON "OnboardingSession"("uploadToken");
