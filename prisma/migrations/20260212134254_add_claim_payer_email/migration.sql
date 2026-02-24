-- DropIndex
DROP INDEX "Order_userId_idx";

-- AlterTable
ALTER TABLE "GenerationJob" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Order" ALTER COLUMN "productType" SET DEFAULT 'BOOK';

-- AlterTable
ALTER TABLE "StepRun" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- RenameIndex
ALTER INDEX "GenerationArtifact_orderId_type_index_promptVersion_promptHash_" RENAME TO "GenerationArtifact_orderId_type_index_promptVersion_promptH_key";
