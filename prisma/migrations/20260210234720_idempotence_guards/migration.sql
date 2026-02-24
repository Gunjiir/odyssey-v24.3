-- Idempotence guards

CREATE TYPE "PaymentProvider" AS ENUM ('STRIPE');

ALTER TABLE "Order" ADD COLUMN "paymentProvider" "PaymentProvider";

CREATE UNIQUE INDEX "Order_paymentProvider_stripePaymentIntentId_key" ON "Order"("paymentProvider", "stripePaymentIntentId");

CREATE TYPE "PipelineStep" AS ENUM ('TEXT','IMAGE','PDF_BOOK','PDF_WORKBOOK','PDF_PACK','PRINT','WORKBOOK');
CREATE TYPE "StepRunStatus" AS ENUM ('RUNNING','DONE','ERROR');

CREATE TABLE "StepRun" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "step" "PipelineStep" NOT NULL,
    "version" TEXT NOT NULL,
    "status" "StepRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StepRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StepRun_orderId_step_version_key" ON "StepRun"("orderId", "step", "version");
CREATE INDEX "StepRun_orderId_idx" ON "StepRun"("orderId");

ALTER TABLE "StepRun" ADD CONSTRAINT "StepRun_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Asset" ADD COLUMN "pageIndex" INTEGER;
ALTER TABLE "Asset" ADD COLUMN "version" TEXT;

CREATE UNIQUE INDEX "Asset_sessionId_kind_pageIndex_version_key" ON "Asset"("sessionId", "kind", "pageIndex", "version");

DROP INDEX IF EXISTS "PrintOrder_providerOrderId_key";
CREATE UNIQUE INDEX "PrintOrder_provider_providerOrderId_key" ON "PrintOrder"("provider", "providerOrderId");
