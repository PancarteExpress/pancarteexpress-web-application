-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'ERROR');

-- CreateEnum
CREATE TYPE "VerificationVerdict" AS ENUM ('PASS', 'FAIL', 'UNCERTAIN');

-- CreateTable
CREATE TABLE "ServiceVerification" (
    "id" TEXT NOT NULL,
    "optimoId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "addressNumber" INTEGER NOT NULL,
    "serviceAddressId" TEXT,
    "isOpenHouseRemoval" BOOLEAN NOT NULL DEFAULT false,
    "optimoStatus" TEXT,
    "completedAt" TIMESTAMP(3),
    "note" TEXT,
    "distanceMeters" DOUBLE PRECISION,
    "photoCount" INTEGER NOT NULL DEFAULT 0,
    "fetchError" TEXT,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "verdict" "VerificationVerdict",
    "confidence" DOUBLE PRECISION,
    "summary" TEXT,
    "findings" JSONB,
    "model" TEXT,
    "promptVersion" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "analyzedAt" TIMESTAMP(3),
    "reviewVerdict" "VerificationVerdict",
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncCursor" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyncCursor_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceVerification_optimoId_key" ON "ServiceVerification"("optimoId");

-- CreateIndex
CREATE INDEX "ServiceVerification_completedAt_idx" ON "ServiceVerification"("completedAt");

-- CreateIndex
CREATE INDEX "ServiceVerification_status_nextAttemptAt_idx" ON "ServiceVerification"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "ServiceVerification_verdict_reviewedAt_idx" ON "ServiceVerification"("verdict", "reviewedAt");

-- CreateIndex
CREATE INDEX "ServiceVerification_serviceAddressId_idx" ON "ServiceVerification"("serviceAddressId");

-- CreateIndex
CREATE INDEX "ServiceVerification_addressNumber_idx" ON "ServiceVerification"("addressNumber");

-- AddForeignKey
ALTER TABLE "ServiceVerification" ADD CONSTRAINT "ServiceVerification_serviceAddressId_fkey" FOREIGN KEY ("serviceAddressId") REFERENCES "ServiceAddress"("id") ON DELETE SET NULL ON UPDATE CASCADE;
