-- AlterTable
ALTER TABLE "LegacyOrder" ADD COLUMN     "lastSentAt" TIMESTAMP(3),
ADD COLUMN     "lastSentTo" TEXT;
