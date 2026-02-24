-- CreateEnum
CREATE TYPE "PrintProvider" AS ENUM ('GELATO');

-- CreateEnum
CREATE TYPE "PrintStatus" AS ENUM ('NOT_REQUESTED', 'SUBMITTED', 'IN_PRODUCTION', 'SHIPPED', 'DELIVERED', 'FAILED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "gelatoOrderReferenceId" TEXT,
ADD COLUMN     "printIncluded" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "printStatus" "PrintStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
ADD COLUMN     "quantity" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "shippingAddressId" TEXT;

-- CreateTable
CREATE TABLE "ShippingAddress" (
    "id" TEXT NOT NULL,
    "firstName" VARCHAR(40) NOT NULL,
    "lastName" VARCHAR(40) NOT NULL,
    "email" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(40),
    "address1" VARCHAR(80) NOT NULL,
    "address2" VARCHAR(80),
    "city" VARCHAR(60) NOT NULL,
    "postalCode" VARCHAR(20) NOT NULL,
    "region" VARCHAR(60),
    "countryCode" CHAR(2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingAddress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintOrder" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" "PrintProvider" NOT NULL,
    "providerOrderId" TEXT NOT NULL,
    "providerReferenceId" TEXT,
    "status" "PrintStatus" NOT NULL DEFAULT 'SUBMITTED',
    "trackingUrl" TEXT,
    "trackingNumber" TEXT,
    "carrier" TEXT,
    "lastEventJson" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrintOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrintOrder_orderId_key" ON "PrintOrder"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PrintOrder_providerOrderId_key" ON "PrintOrder"("providerOrderId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_shippingAddressId_fkey" FOREIGN KEY ("shippingAddressId") REFERENCES "ShippingAddress"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrintOrder" ADD CONSTRAINT "PrintOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
