-- Add enums
CREATE TYPE "GenerationJobStatus" AS ENUM ('QUEUED','RUNNING','DONE','ERROR');
CREATE TYPE "ArtifactType" AS ENUM ('STORY_JSON','IMAGE_PAGE','PDF_BOOK','PDF_WORKBOOK','PDF_CORRECTIONS','PRINT_INTERIOR','PRINT_COVER','QR_CODE');
CREATE TYPE "WebhookProvider" AS ENUM ('STRIPE','GELATO');

-- Alter OnboardingSession
ALTER TABLE "OnboardingSession"
  ADD COLUMN "retentionUntil" TIMESTAMP(3),
  ADD COLUMN "consentVersion" TEXT,
  ADD COLUMN "consentAt" TIMESTAMP(3),
  ADD COLUMN "childPhotoKey" TEXT,
  ADD COLUMN "parentPhotoKey" TEXT;

-- Alter Order
ALTER TABLE "Order"
  ADD COLUMN "lineItems" JSONB;

-- Alter Asset
ALTER TABLE "Asset"
  ADD COLUMN "storageKey" TEXT;

-- Create GenerationJob
CREATE TABLE "GenerationJob" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "status" "GenerationJobStatus" NOT NULL DEFAULT 'QUEUED',
  "promptVersionText" TEXT NOT NULL DEFAULT 'v1.0',
  "promptVersionImage" TEXT NOT NULL DEFAULT 'v1.0',
  "promptVersionWorkbook" TEXT NOT NULL DEFAULT 'v1.0',
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "errorCode" TEXT,
  "errorMessageDev" TEXT,
  "errorMessageUser" TEXT,
  "metricsJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GenerationJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GenerationJob_orderId_key" ON "GenerationJob"("orderId");

ALTER TABLE "GenerationJob"
  ADD CONSTRAINT "GenerationJob_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create Artifact
CREATE TABLE "Artifact" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "jobId" TEXT,
  "type" "ArtifactType" NOT NULL,
  "storageKey" TEXT,
  "url" TEXT,
  "mimeType" TEXT,
  "pageNumber" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Artifact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Artifact_orderId_idx" ON "Artifact"("orderId");

ALTER TABLE "Artifact"
  ADD CONSTRAINT "Artifact_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Artifact"
  ADD CONSTRAINT "Artifact_jobId_fkey"
  FOREIGN KEY ("jobId") REFERENCES "GenerationJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create WebhookEvent
CREATE TABLE "WebhookEvent" (
  "id" TEXT NOT NULL,
  "provider" "WebhookProvider" NOT NULL,
  "eventId" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "payloadJson" JSONB NOT NULL,
  CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_key" ON "WebhookEvent"("provider", "eventId");

-- Create DataDeletionRequest
CREATE TABLE "DataDeletionRequest" (
  "id" TEXT NOT NULL,
  "email" TEXT,
  "sessionId" TEXT,
  "orderId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "DataDeletionRequest_pkey" PRIMARY KEY ("id")
);
