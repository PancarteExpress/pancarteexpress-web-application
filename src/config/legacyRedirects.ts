import type { Redirect } from 'next/dist/lib/load-custom-routes';
import type { CategorySlug } from '../lib/catalog/categories';

/**
 * Redirections permanentes des anciennes URL WordPress/WooCommerce vers le nouveau site.
 * Actives seulement quand le domaine pointe vers Vercel.
 * L'ordre compte : les règles précises d'abord, les filets (:path*) à la fin.
 */

// Vérifié par TypeScript : un nom de catégorie invalide fait échouer `tsc`
const cat = (slug: CategorySlug) => slug;

/** Ancien slug WooCommerce → slug du nouveau catalogue (/fr/shop/<slug>) */
const LEGACY_PRODUCTS: Record<string, string> = {
  'sachet-de-vis-en-nylon': 'sachet-vis-nylon',
  'sachet-de-rondelles-en-nylon': 'sachet-rondelles-nylon',
  'sachet-de-papillons-en-nylon': 'sachet-papillons-nylon',
  'ancrage-pour-poteaux-en-aluminium-et-poteaux-engel-et-volkers': 'ancrage-poteau-aluminium-engel-volkers',
  'attache-en-metal-c-clip-pour-poteaux-en-aluminium': 'attache-metal-c-clip',
  'attache-en-plastique-pour-poteau-potence-colonial': 'attache-plastique-potence-colonial',
  'tige-vissable-framd': 'tige-vissable-framd',
  'tige-ancrage-framd': 'tige-ancrage-framd',
  'structure-large-framd': 'structure-large-framd',
  'structure-mini-framd': 'structure-mini-framd',
  'structure-mini-en-v-framd': 'structure-mini-v-framd',
  'structure-en-aluminium-framd': 'structure-standard-framd',
  'structure-standard-en-v-framd': 'structure-standard-v-framd',
  'poteau-blanc-en-plastique-36-avec-vis-en-nylon': 'poteau-plastique-36-vis-nylon',
  'poteau-blanc-en-plastique-48-avec-vis-en-nylon': 'poteau-plastique-48-vis-nylon',
  'location-structure-mini-framd': 'location-structure-mini-framd',
  'location-structure-standard-framd': 'location-structure-standard-framd',
  'location-structure-mini-en-v': 'location-structure-mini-v-framd',
  'location-structure-standard-en-v-framd': 'location-structure-standard-v-framd',
  'location-structure-large-framd': 'location-structure-large-framd',
  'manchon-de-poteau-de-signalisation': 'manchon-poteau-signalisation',
  'poteau-signalitique-en-u-8-pieds': 'poteau-signaletique-u-8-pieds',
  'ancrage-en-metal-pour-poteau-colonial': 'ancrage-metal-poteau-colonial',
  'ancrage-en-metal-en-v': 'ancrage-metal-v',
  'boite-a-cle': 'boites-a-cles',
  'ensemble-poteau-blanc-en-plastique-36-et-ancrage': 'ensemble-poteau-plastique-36-ancrage',
  'poteau-potence-colonial-avec-ancrage': 'poteau-potence-colonial-ancrage',
  'poteau-potence-en-aluminium-avec-ancrage': 'poteau-potence-aluminium-ancrage',
  'poteau-potence-en-aluminium-engel-et-volkers-avec-ancrage': 'poteau-potence-aluminium-engel-volkers-ancrage',
};

/** [ancienne URL, nouvelle URL] — pages, catégories et produits retirés */
const LEGACY_PAGES: [string, string][] = [
  // Pages FR
  ['/contact', '/fr/contact'],
  ['/panier', '/fr/cart'],
  ['/mon-compte/:path*', '/fr/dashboard'],
  ['/commande/:path*', '/fr/cart/checkout'],
  ['/boutique', '/fr/shop'],
  ['/services-residentiels', '/fr/residential'],
  ['/services-commercial', '/fr/services'],
  ['/ouverture-de-compte', '/fr/register'],
  ['/avez-vous-un-compte', '/fr/login'],
  ['/demande-en-ligne', '/fr/services'],
  ['/nouveau-formulaire', '/fr/services'],
  ['/produit/demande', '/fr/services'],
    ['/politique-de-confidentialite', '/fr/privacy-policy'],

  // Catégories FR → filtre de la boutique
  ['/categorie-produit/accessoires', `/fr/shop?category=${cat('keyboxes')}`],
  ['/categorie-produit/ancrages', `/fr/shop?category=${cat('anchors')}`],
  ['/categorie-produit/poteaux', `/fr/shop?category=${cat('poles')}`],
  ['/categorie-produit/quincaillerie', `/fr/shop?category=${cat('hardware')}`],
  ['/categorie-produit/structures-commerciales/:path*', `/fr/shop?category=${cat('bigFormatStructure')}`],
  ['/categorie-produit/formulaire-de-demande', '/fr/services'],
  ['/categorie-produit/:path*', '/fr/shop'],

  // Produits retirés → leur catégorie
  ['/produit/ancrage-en-metal-standard', `/fr/shop?category=${cat('anchors')}`],
  ['/produit/poteau-potence-en-plastique-blanc-avec-ancrage', `/fr/shop?category=${cat('poles')}`],

  // Pages EN (/en/contact, /en/shop et /en/cart existent déjà : pas de règle)
  ['/en/checkout', '/en/cart/checkout'],
  ['/en/my-account/:path*', '/en/dashboard'],
  ['/en/home-page-2', '/en'],
  ['/en/do-you-have-an-account', '/en/login'],
  ['/en/online-request', '/en/services'],
  ['/en/services-commercial', '/en/services'],
  ['/en/residential-services', '/en/residential'],
  ['/en/account-opening', '/en/register'],
  ['/en/produit/request', '/en/services'],
  ['/en/produit/36-white-plastic-post-with-nylon-screws', '/en/shop/poteau-plastique-36-vis-nylon'],
  ['/en/produit/48-white-plastic-post-with-nylon-screws', '/en/shop/poteau-plastique-48-vis-nylon'],
  ['/en/produit/:path*', '/en/shop'],
];

export function legacyRedirects(): Redirect[] {
  return [
    ...LEGACY_PAGES.map(([source, destination]) => ({ source, destination, permanent: true as const })),
    ...Object.entries(LEGACY_PRODUCTS).map(([oldSlug, slug]) => ({
      source: `/produit/${oldSlug}`,
      destination: `/fr/shop/${slug}`,
      permanent: true as const,
    })),
    // Le slug WP contient « ″ » encodé (%e2%80%b3) : on matche par préfixe
    {
      source: '/produit/:slug(ensemble-poteau-blanc-en-plastique-48.*)',
      destination: '/fr/shop/ensemble-poteau-plastique-48-ancrage',
      permanent: true,
    },
    // Filet : tout autre ancien produit → boutique (toujours en dernier)
    { source: '/produit/:path*', destination: '/fr/shop', permanent: true },
  ];
}