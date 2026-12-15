import type { CategorySlug } from './categories';

type ShopImage = `/shop/${string}`;

/** Une option choisie par le client (ex. quantité, couleur, type d'ancrage) */
export interface ProductOption {
  /** Clé du libellé : shop.optionLabels.<key> */
  key: string;
  /** Valeurs possibles, dans l'ordre d'affichage ; libellés dans products.json : <slug>.optionValues.<key>.<valeur> */
  values: readonly [string, ...string[]];
}

/** Une combinaison d'options et son prix */
export interface ProductVariant {
  /** Identifiant permanent (enregistré dans les paniers et les commandes) : ne jamais le modifier une fois en ligne */
  id: string;
  /** Valeur choisie pour chaque option du produit */
  selection: Readonly<Record<string, string>>;
  price: number; // cents
}

export interface Product {
  /** Identifiant permanent : ne jamais le modifier une fois en ligne */
  slug: string;
  /** Au moins une catégorie ; un produit peut en avoir plusieurs */
  categories: readonly [CategorySlug, ...CategorySlug[]];
  /** Prix sans variante, ou prix « à partir de » d'un produit à variantes (le plus bas) */
  price: number; // cents
  image: ShopImage;
  gallery?: readonly ShopImage[];
  /** Options à choisir ; si présentes, `variants` donne le prix de chaque combinaison */
  options?: readonly ProductOption[];
  variants?: readonly ProductVariant[];
  isActive: boolean;
}

const RENTAL_PLANS = ['2d', '7d', '1m', '3m', '6m', '12m'] as const;
const TRAVEL_ZONES = ['lasalle25', 'montreal', 'quebec100'] as const;

type RentalPlan = (typeof RENTAL_PLANS)[number];
type TravelZone = (typeof TRAVEL_ZONES)[number];

/** Frais de déplacement ajoutés au prix du forfait (cents) */
const TRAVEL_FEES: Record<TravelZone, number> = {
  lasalle25: 0,
  montreal: 6000,
  quebec100: 15000,
};

const RENTAL_OPTIONS: readonly ProductOption[] = [
  { key: 'rentalPlan', values: RENTAL_PLANS },
  { key: 'travelZone', values: TRAVEL_ZONES },
];

/** Variantes d'une location : prix du forfait (zone de 25 km) + frais de déplacement de la zone, sauf exceptions */
function rentalVariants(
  slug: string,
  planPrices: Record<RentalPlan, number>,
  /** Prix exacts qui ne suivent pas la règle, ex. { '7d-quebec100': 39999 } */
  overrides: Partial<Record<`${RentalPlan}-${TravelZone}`, number>> = {},
): ProductVariant[] {
  return RENTAL_PLANS.flatMap((plan) =>
    TRAVEL_ZONES.map((zone) => ({
      id: `${slug}-${plan}-${zone}`,
      selection: { rentalPlan: plan, travelZone: zone },
      price: overrides[`${plan}-${zone}`] ?? planPrices[plan] + TRAVEL_FEES[zone],
    })),
  );
}

// Noms et descriptions : messages/{fr,en}/products.json, clé = slug
const PRODUCT_LIST = [
  // Boîtes à clés
  { slug: 'boites-a-cles', categories: ['keyboxes'], price: 3000, image: '/shop/keyboxes/keyboxes1.jpg', isActive: true },

  // Ancrages
  { slug: 'ancrage-metal-v', categories: ['anchors'], price: 2700, image: '/shop/anchors/anchors1-1.jpg', gallery: ['/shop/anchors/anchors1-2.jpg'], isActive: true },
  { slug: 'ancrage-metal-poteau-colonial', categories: ['anchors'], price: 2400, image: '/shop/anchors/anchors2.jpg', isActive: true },
  { slug: 'ancrage-poteau-aluminium-engel-volkers', categories: ['anchors'], price: 3500, image: '/shop/anchors/anchors4.jpg', isActive: true },
  { slug: 'ensemble-poteau-plastique-36-ancrage', categories: ['poles', 'anchors'], price: 6000, image: '/shop/poles/poles1.jpg', isActive: true },
  //{ slug: 'ensemble-poteau-plastique-48-ancrage', categories: ['poles', 'anchors'], price: 6500, image: '/shop/poles/poles2.jpg', isActive: true },
  { slug: 'manchon-poteau-signalisation', categories: ['anchors', 'hardware'], price: 4500, image: '/shop/anchors/anchors7-1.jpg', gallery: ['/shop/anchors/anchors7-2.jpg'], isActive: true },
  { slug: 'tige-vissable-framd', categories: ['anchors'], price: 2500, image: '/shop/anchors/anchors8-1.jpg', gallery: ['/shop/anchors/anchors8-2.jpg', '/shop/anchors/anchors8-3.jpg'], isActive: true },
  { slug: 'tige-ancrage-framd', categories: ['anchors'], price: 1600, image: '/shop/anchors/anchors9-1.jpg', gallery: ['/shop/anchors/anchors9-2.jpg', '/shop/anchors/anchors9-3.jpg'],options: [{ key: 'pack', values: ['1', '6', '12'] }], 
    variants: [
      { id: 'tige-ancrage-framd-1', selection: { pack: '1' }, price: 1600 },
      { id: 'tige-ancrage-framd-6', selection: { pack: '6' }, price: 7500 },
      { id: 'tige-ancrage-framd-12', selection: { pack: '12' }, price: 13000 },
    ], isActive: true },

  // Poteaux
  { slug: 'poteau-plastique-36-vis-nylon', categories: ['poles'], price: 3600, image: '/shop/poles/poles3.jpg', isActive: true },
  //{ slug: 'poteau-plastique-48-vis-nylon', categories: ['poles'], price: 4100, image: '/shop/poles/poles4.jpg', isActive: true },
  { slug: 'poteau-potence-colonial-ancrage', categories: ['poles'], price: 12500, image: '/shop/poles/poles5.jpg', options: [{ key: 'color', values: ['white', 'black'] }],
    variants: [
      { id: 'poteau-potence-colonial-ancrage-white', selection: { color: 'white' }, price: 12500 },
      { id: 'poteau-potence-colonial-ancrage-black', selection: { color: 'black' }, price: 12500 },
    ], isActive: true },
  { slug: 'poteau-potence-aluminium-ancrage', categories: ['poles'], price: 15500, image: '/shop/poles/poles6-1.jpg', gallery: ['/shop/poles/poles6-2.jpg', '/shop/poles/poles6-3.jpg', '/shop/poles/poles6-4.jpg'], 
    options: [
      { key: 'anchorType', values: ['standard', 'reinforced'] },
      { key: 'color', values: ['white', 'black'] },
    ], 
    variants: [
    { id: 'poteau-potence-aluminium-ancrage-standard-white', selection: { anchorType: 'standard', color: 'white' }, price: 15500 },
    { id: 'poteau-potence-aluminium-ancrage-standard-black', selection: { anchorType: 'standard', color: 'black' }, price: 15500 },
    { id: 'poteau-potence-aluminium-ancrage-reinforced-white', selection: { anchorType: 'reinforced', color: 'white' }, price: 16800 },
    { id: 'poteau-potence-aluminium-ancrage-reinforced-black', selection: { anchorType: 'reinforced', color: 'black' }, price: 16800 },
    ], isActive: true },
  { slug: 'poteau-potence-aluminium-engel-volkers-ancrage', categories: ['poles'], price: 16600, image: '/shop/poles/poles7-1.jpg', gallery: ['/shop/poles/poles7-2.jpg'],
    options: [{ key: 'anchorType', values: ['standard', 'reinforced'] }],
    variants: [
      { id: 'poteau-potence-aluminium-engel-volkers-ancrage-standard', selection: { anchorType: 'standard' }, price: 16600 },
      { id: 'poteau-potence-aluminium-engel-volkers-ancrage-reinforced', selection: { anchorType: 'reinforced' }, price: 18900 },
    ],
    isActive: true,
   },
  { slug: 'poteau-signaletique-u-8-pieds', categories: ['poles'], price: 12500, image: '/shop/poles/poles9-1.jpg', gallery: ['/shop/poles/poles9-2.jpg'], isActive: true },

  // Quincaillerie
  { slug: 'attache-metal-c-clip', categories: ['hardware'], price: 100, image: '/shop/hardware/hardware1.jpg', isActive: true },
  { slug: 'attache-plastique-potence-colonial', categories: ['hardware'], price: 150, image: '/shop/hardware/hardware2-1.jpg', gallery: ['/shop/hardware/hardware2-2.jpg'], 
    options: [{ key: 'color', values: ['white', 'black'] }],
    variants: [
      { id: 'attache-plastique-potence-colonial-white', selection: { color: 'white' }, price: 150 },
      { id: 'attache-plastique-potence-colonial-black', selection: { color: 'black' }, price: 150 },
    ],
    isActive: true,
  },
  { slug: 'sachet-papillons-nylon', categories: ['hardware'], price: 3000, image: '/shop/hardware/hardware4.jpg', isActive: true },
  { slug: 'sachet-rondelles-nylon', categories: ['hardware'], price: 1350, image: '/shop/hardware/hardware5.jpg', isActive: true },
  { slug: 'sachet-vis-nylon', categories: ['hardware'], price: 4500, image: '/shop/hardware/hardware6.jpg', isActive: true },

  // Structures grand format
  {
    slug: 'structure-large-framd', categories: ['bigFormatStructure'], price: 188800, image: '/shop/bigFormatStructure/bigFormatStructure1-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure1-2.jpg', '/shop/bigFormatStructure/bigFormatStructure1-3.jpg'],
    options: [
      { key: 'bannerType', values: ['rigid', 'flexible'] },
      { key: 'dimensions', values: ['4x8', '5x8', '6x8', '4x10', '4x12'] },
    ],
    variants: [
      { id: 'structure-large-framd-rigid-4x8', selection: { bannerType: 'rigid', dimensions: '4x8' }, price: 191100 },
      { id: 'structure-large-framd-rigid-5x8', selection: { bannerType: 'rigid', dimensions: '5x8' }, price: 191100 },
      { id: 'structure-large-framd-rigid-6x8', selection: { bannerType: 'rigid', dimensions: '6x8' }, price: 191100 },
      { id: 'structure-large-framd-rigid-4x10', selection: { bannerType: 'rigid', dimensions: '4x10' }, price: 191100 },
      { id: 'structure-large-framd-flexible-4x8', selection: { bannerType: 'flexible', dimensions: '4x8' }, price: 188800 },
      { id: 'structure-large-framd-flexible-5x8', selection: { bannerType: 'flexible', dimensions: '5x8' }, price: 188800 },
      { id: 'structure-large-framd-flexible-6x8', selection: { bannerType: 'flexible', dimensions: '6x8' }, price: 188800 },
      { id: 'structure-large-framd-flexible-4x10', selection: { bannerType: 'flexible', dimensions: '4x10' }, price: 188800 },
      { id: 'structure-large-framd-flexible-4x12', selection: { bannerType: 'flexible', dimensions: '4x12' }, price: 188800 },
    ],
    isActive: true,
  },
  { slug: 'structure-mini-v-framd', categories: ['bigFormatStructure'], price: 133300, image: '/shop/bigFormatStructure/bigFormatStructure2-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure2-2.jpg', '/shop/bigFormatStructure/bigFormatStructure2-3.jpg'], 
    options: [{ 
      key: 'woodFrameSize', 
      values: ['3x5', '4x4', '4x6', '6x6'] 
    }],
    variants: [
      { id: 'structure-mini-v-framd-3x5', selection: { woodFrameSize: '3x5' }, price: 133300 },
      { id: 'structure-mini-v-framd-4x4', selection: { woodFrameSize: '4x4' }, price: 133300 },
      { id: 'structure-mini-v-framd-4x6', selection: { woodFrameSize: '4x6' }, price: 133300 },
      { id: 'structure-mini-v-framd-6x6', selection: { woodFrameSize: '6x6' }, price: 133300 },
    ],
    isActive: true },
  { slug: 'structure-mini-framd', categories: ['bigFormatStructure'], price: 103000, image: '/shop/bigFormatStructure/bigFormatStructure3-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure3-2.jpg', '/shop/bigFormatStructure/bigFormatStructure3-3.jpg', '/shop/bigFormatStructure/bigFormatStructure3-4.jpg', '/shop/bigFormatStructure/bigFormatStructure3-5.jpg'],
    options: [{ 
      key: 'nailingBoardSize', 
      values: ['2x4', '3x5', '4x4', '4x6'] 
    }],
    variants: [
      { id: 'structure-mini-framd-2x4', selection: { nailingBoardSize: '2x4' }, price: 103000 },
      { id: 'structure-mini-framd-3x5', selection: { nailingBoardSize: '3x5' }, price: 103000 },
      { id: 'structure-mini-framd-4x4', selection: { nailingBoardSize: '4x4' }, price: 103000 },
      { id: 'structure-mini-framd-4x6', selection: { nailingBoardSize: '4x6' }, price: 103000 },
    ],
    isActive: true,
  },
  { slug: 'structure-standard-framd', categories: ['bigFormatStructure'], price: 152000, image: '/shop/bigFormatStructure/bigFormatStructure4-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure4-2.jpg', '/shop/bigFormatStructure/bigFormatStructure4-3.jpg', '/shop/bigFormatStructure/bigFormatStructure4-4.jpg', '/shop/bigFormatStructure/bigFormatStructure4-5.jpg', '/shop/bigFormatStructure/bigFormatStructure4-6.jpg'],
    options: [{ 
      key: 'nailingBoardSize', 
      values: ['4x4', '4x6', '4x8'] }],
    variants: [
      { id: 'structure-standard-framd-4x4', selection: { nailingBoardSize: '4x4' }, price: 152000 },
      { id: 'structure-standard-framd-4x6', selection: { nailingBoardSize: '4x6' }, price: 152000 },
      { id: 'structure-standard-framd-4x8', selection: { nailingBoardSize: '4x8' }, price: 152000 },
    ],
    isActive: true },
  { slug: 'structure-standard-v-framd', categories: ['bigFormatStructure'], price: 222200, image: '/shop/bigFormatStructure/bigFormatStructure5-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure5-2.jpg', '/shop/bigFormatStructure/bigFormatStructure5-3.jpg', '/shop/bigFormatStructure/bigFormatStructure5-4.jpg', '/shop/bigFormatStructure/bigFormatStructure5-5.jpg'],
    options: [{ 
      key: 'nailingBoardSize', 
      values: ['4x6', '4x8', '8x8'] 
    }],
    variants: [
      { id: 'structure-standard-v-framd-4x6', selection: { nailingBoardSize: '4x6' }, price: 222200 },
      { id: 'structure-standard-v-framd-4x8', selection: { nailingBoardSize: '4x8' }, price: 222200 },
      { id: 'structure-standard-v-framd-8x8', selection: { nailingBoardSize: '8x8' }, price: 222200 },
    ],
    isActive: true,
   },
  { slug: 'location-structure-large-framd', categories: ['bigFormatStructure'], price: 26500, image: '/shop/bigFormatStructure/bigFormatStructure6-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure6-2.jpg', '/shop/bigFormatStructure/bigFormatStructure6-3.jpg'],
    options: RENTAL_OPTIONS,
    variants: rentalVariants('location-structure-large-framd', {
      '2d': 26500, 
      '7d': 35000, 
      '1m': 43500, 
      '3m': 57500, 
      '6m': 71000, 
      '12m': 89000,
    }),
    isActive: true 
  },
  { slug: 'location-structure-mini-framd', categories: ['bigFormatStructure'], price: 20000, image: '/shop/bigFormatStructure/bigFormatStructure7-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure7-2.jpg', '/shop/bigFormatStructure/bigFormatStructure7-3.jpg', '/shop/bigFormatStructure/bigFormatStructure7-4.jpg'],
    options: RENTAL_OPTIONS,
    variants: rentalVariants('location-structure-mini-framd', {
      '2d': 20000, 
      '7d': 25000, 
      '1m': 30000, 
      '3m': 39000, 
      '6m': 47500, 
      '12m': 58500,
    }),
    isActive: true, 
  },
  { slug: 'location-structure-standard-framd', categories: ['bigFormatStructure'], price: 23500, image: '/shop/bigFormatStructure/bigFormatStructure8-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure8-2.jpg', '/shop/bigFormatStructure/bigFormatStructure8-3.jpg', '/shop/bigFormatStructure/bigFormatStructure8-4.jpg', '/shop/bigFormatStructure/bigFormatStructure8-5.jpg', '/shop/bigFormatStructure/bigFormatStructure8-6.jpg'],
    options: RENTAL_OPTIONS,
    variants: rentalVariants('location-structure-standard-framd', {
      '2d': 23500, 
      '7d': 31000, 
      '1m': 38500, 
      '3m': 51000, 
      '6m': 63000, 
      '12m': 78500,
    }, { '7d-quebec100': 40000 },), // Seule exception : forfait 7 jours pour la zone de 100 km autour de Québec
    isActive: true, 
  },
  { slug: 'location-structure-mini-v-framd', categories: ['bigFormatStructure'], price: 22500, image: '/shop/bigFormatStructure/bigFormatStructure9-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure9-2.jpg', '/shop/bigFormatStructure/bigFormatStructure9-3.jpg'],
    options: RENTAL_OPTIONS,
    variants: rentalVariants('location-structure-mini-v-framd', {
      '2d': 22500, 
      '7d': 28500, 
      '1m': 34000, 
      '3m': 43500, 
      '6m': 52500, 
      '12m': 64000,
    }),
    isActive: true,
  },
  { slug: 'location-structure-standard-v-framd', categories: ['bigFormatStructure'], price: 30000, image: '/shop/bigFormatStructure/bigFormatStructure10-1.jpg', gallery: ['/shop/bigFormatStructure/bigFormatStructure10-2.jpg', '/shop/bigFormatStructure/bigFormatStructure10-3.jpg', '/shop/bigFormatStructure/bigFormatStructure10-4.jpg', '/shop/bigFormatStructure/bigFormatStructure10-5.jpg'],
    options: RENTAL_OPTIONS,
    variants: rentalVariants('location-structure-standard-v-framd', {
      '2d': 30000, 
      '7d': 40000, 
      '1m': 49000, 
      '3m': 51000, 
      '6m': 80000, 
      '12m': 99500,
    }),
    isActive: true,
  },
] as const satisfies readonly Product[];

export type ProductSlug = (typeof PRODUCT_LIST)[number]['slug'];

// Exposé avec le type large : évite que TypeScript fige chaque produit sur ses valeurs littérales
export const PRODUCTS: readonly Product[] = PRODUCT_LIST;

export function hasVariants(product: Product): boolean {
  return (product.variants?.length ?? 0) > 0;
}

/** Variante correspondant exactement aux options choisies, ou undefined */
export function findVariant(product: Product, selection: Record<string, string>): ProductVariant | undefined {
  return product.variants?.find((v) =>
    (product.options ?? []).every((o) => v.selection[o.key] === selection[o.key]),
  );
}

export function getVariantById(product: Product, variantId: string): ProductVariant | undefined {
  return product.variants?.find((v) => v.id === variantId);
}

/** Prix unitaire selon la variante choisie ; undefined si la combinaison n'est pas valide */
export function getUnitPrice(product: Product, variantId?: string): number | undefined {
  if (!hasVariants(product)) return variantId ? undefined : product.price;
  return variantId ? getVariantById(product, variantId)?.price : undefined;
}