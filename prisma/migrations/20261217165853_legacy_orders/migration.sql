-- CreateTable
CREATE TABLE "LegacyOrder" (
    "id" TEXT NOT NULL,
    "wcOrderId" INTEGER NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "placedAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "wasMember" BOOLEAN NOT NULL,
    "accountEmail" TEXT,
    "customerName" TEXT,
    "companyName" TEXT,
    "billingEmail" TEXT,
    "totalCents" INTEGER,
    "taxCents" INTEGER,
    "shippingCents" INTEGER,
    "paymentMethod" TEXT,
    "customerNote" TEXT,
    "billing" JSONB NOT NULL,
    "shipping" JSONB,
    "items" JSONB NOT NULL,
    "fees" JSONB,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegacyOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LegacyOrder_wcOrderId_key" ON "LegacyOrder"("wcOrderId");

-- CreateIndex
CREATE INDEX "LegacyOrder_accountEmail_idx" ON "LegacyOrder"("accountEmail");

-- CreateIndex
CREATE INDEX "LegacyOrder_billingEmail_idx" ON "LegacyOrder"("billingEmail");

-- CreateIndex
CREATE INDEX "LegacyOrder_placedAt_idx" ON "LegacyOrder"("placedAt");
