import type { MetadataRoute } from 'next';
import { getActiveProducts } from '@/lib/catalog/catalog';
 
const SITE_URL = (process.env.SITE_URL ?? 'https://pancarteexpress.com').replace(/\/$/, '');
const LOCALES = ['fr', 'en'] as const;
 
/** Pages publiques à indexer (sans le préfixe de langue). Panier, connexion et comptes exclus. */
const PUBLIC_PAGES: { path: string; priority: number }[] = [
  { path: '', priority: 1 },
  { path: '/residential', priority: 0.9 },
  { path: '/services', priority: 0.9 },
  { path: '/bigFormat', priority: 0.9 },
  { path: '/shop', priority: 0.8 },
  { path: '/contact', priority: 0.6 },
  { path: '/privacy-policy', priority: 0.2 },
];
 
/** Une entrée par langue, chacune déclarant sa version dans l'autre langue (hreflang) */
function entries(path: string, priority: number): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`]));
  return LOCALES.map((locale) => ({
    url: `${SITE_URL}/${locale}${path}`,
    changeFrequency: 'monthly',
    priority,
    alternates: { languages },
  }));
}
 
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PUBLIC_PAGES.flatMap(({ path, priority }) => entries(path, priority)),
    ...getActiveProducts().flatMap((p) => entries(`/shop/${p.slug}`, 0.7)),
  ];
}
 