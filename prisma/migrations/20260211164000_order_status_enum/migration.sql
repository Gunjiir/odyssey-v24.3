-- Align OrderStatus enum with schema
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";

CREATE TYPE "OrderStatus" AS ENUM (
  'PENDING',
  'PAID',
  'QUEUED',
  'GENERATING',
  'PRINTING',
  'SHIPPED',
  'DONE',
  'ERROR'
);

ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Order"
  ALTER COLUMN "status" TYPE "OrderStatus"
  USING (
    CASE
      WHEN status::text = 'DRAFT' THEN 'PENDING'
      WHEN status::text = 'RUNNING' THEN 'GENERATING'
      ELSE status::text
    END
  )::"OrderStatus";

ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'PENDING';

DROP TYPE "OrderStatus_old";
