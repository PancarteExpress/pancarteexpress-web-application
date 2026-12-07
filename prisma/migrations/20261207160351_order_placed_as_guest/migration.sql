-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "placedAsGuest" BOOLEAN NOT NULL DEFAULT false;
-- Commandes existantes : sans compte = invité
UPDATE "Order" SET "placedAsGuest" = true WHERE "userId" IS NULL;