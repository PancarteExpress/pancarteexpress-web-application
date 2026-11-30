/**
 * Adresse publique du site, pour les liens envoyés par courriel, metadataBase, canonical.
 * 1. SITE_URL si elle est définie (local : localhost ; Production : le domaine)
 * 2. Preview : l'adresse stable de la branche (VERCEL_BRANCH_URL), fournie par Vercel
 * 3. Sinon : le domaine public
 */
function resolveSiteUrl(): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;

  const previewHost = process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL;
  if (process.env.VERCEL_ENV === "preview" && previewHost) return `https://${previewHost}`;

  return "https://pancarteexpress.com";
}

export const SITE_URL = resolveSiteUrl().replace(/\/$/, "");