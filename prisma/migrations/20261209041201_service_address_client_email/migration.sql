-- AlterTable
ALTER TABLE "ServiceAddress" ADD COLUMN     "clientEmailSentAt" TIMESTAMP(3);

-- Adresses existantes : considérées comme envoyées (pas de courriel aux anciennes commandes)
UPDATE "ServiceAddress" SET "clientEmailSentAt" = COALESCE("internalEmailSentAt", now());