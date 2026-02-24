-- CreateEnum
CREATE TYPE "GenerationRunStatus" AS ENUM ('QUEUED','RUNNING','DONE','DONE_WITH_ERRORS','ERROR');

-- CreateTable
CREATE TABLE "DashboardLink" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DashboardLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GenerationRun" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "productType" "ProductType" NOT NULL,
  "runIndex" INTEGER NOT NULL,
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "seasonId" TEXT,
  "status" "GenerationRunStatus" NOT NULL DEFAULT 'QUEUED',
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "inputFormJson" JSONB NOT NULL,
  "identityJson" JSONB,
  "outputsJson" JSONB,
  "metricsJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GenerationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DashboardLink_orderId_key" ON "DashboardLink"("orderId");
CREATE UNIQUE INDEX "DashboardLink_token_key" ON "DashboardLink"("token");

-- CreateIndex
CREATE UNIQUE INDEX "GenerationRun_orderId_runIndex_key" ON "GenerationRun"("orderId", "runIndex");
CREATE INDEX "GenerationRun_orderId_idx" ON "GenerationRun"("orderId");

-- AddForeignKey
ALTER TABLE "DashboardLink" ADD CONSTRAINT "DashboardLink_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GenerationRun" ADD CONSTRAINT "GenerationRun_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
