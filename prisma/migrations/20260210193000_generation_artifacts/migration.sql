-- CreateEnum
CREATE TYPE "GenerationArtifactType" AS ENUM ('STORY','IMAGE','WORKBOOK');

-- CreateEnum
CREATE TYPE "GenerationArtifactStatus" AS ENUM ('PENDING','RUNNING','DONE','ERROR','STALE');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "regenFreeCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "GenerationArtifact" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "type" "GenerationArtifactType" NOT NULL,
  "index" INTEGER,
  "scope" TEXT,
  "status" "GenerationArtifactStatus" NOT NULL DEFAULT 'PENDING',
  "promptVersion" TEXT,
  "promptHash" TEXT,
  "outputUrl" TEXT,
  "outputJson" JSONB,
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "isFree" BOOLEAN NOT NULL DEFAULT true,
  "requiresPayment" BOOLEAN NOT NULL DEFAULT false,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GenerationArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GenerationArtifact_orderId_type_index_promptVersion_promptHash_key"
ON "GenerationArtifact"("orderId", "type", "index", "promptVersion", "promptHash");

-- CreateIndex
CREATE INDEX "GenerationArtifact_orderId_idx" ON "GenerationArtifact"("orderId");

-- AddForeignKey
ALTER TABLE "GenerationArtifact" ADD CONSTRAINT "GenerationArtifact_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
