import { describe, expect, it } from 'vitest';
import {
  PRODUCTS,
  findVariant,
  getUnitPrice,
  getVariantById,
  hasVariants,
  type Product,
} from './products';
import frProducts from '../../../messages/fr/products.json';
import enProducts from '../../../messages/en/products.json';
import frShop from '../../../messages/fr/shop.json';
import enShop from '../../../messages/en/shop.json';

type ProductMessages = Record<string, { optionValues?: Record<string, Record<string, string>> }>;
const productMessages: Record<'fr' | 'en', ProductMessages> = {
  fr: frProducts as ProductMessages,
  en: enProducts as ProductMessages,
};
const optionLabels: Record<'fr' | 'en', Record<string, string>> = {
  fr: (frShop as { optionLabels?: Record<string, string> }).optionLabels ?? {},
  en: (enShop as { optionLabels?: Record<string, string> }).optionLabels ?? {},
};

const simple: Product = {
  slug: 'simple',
  categories: ['hardware'],
  price: 1000,
  image: '/shop/x.jpg',
  isActive: true,
};

const withVariants: Product = {
  slug: 'multi',
  categories: ['poles'],
  price: 1500,
  image: '/shop/y.jpg',
  options: [
    { key: 'size', values: ['s', 'l'] },
    { key: 'color', values: ['white', 'black'] },
  ],
  variants: [
    { id: 'multi-s-white', selection: { size: 's', color: 'white' }, price: 1500 },
    { id: 'multi-l-white', selection: { size: 'l', color: 'white' }, price: 2000 },
    // Pas de « l + black » : combinaison inexistante
    { id: 'multi-s-black', selection: { size: 's', color: 'black' }, price: 1500 },
  ],
  isActive: true,
};

describe('getUnitPrice', () => {
  it('produit simple : son prix, sans variante', () => {
    expect(getUnitPrice(simple)).toBe(1000);
  });

  it('produit simple : refuse une variante', () => {
    expect(getUnitPrice(simple, 'multi-s-white')).toBeUndefined();
  });

  it('produit à variantes : prix de la variante', () => {
    expect(getUnitPrice(withVariants, 'multi-l-white')).toBe(2000);
  });

  it('produit à variantes : refuse une variante manquante', () => {
    expect(getUnitPrice(withVariants)).toBeUndefined();
  });

  it('produit à variantes : refuse une variante inconnue', () => {
    expect(getUnitPrice(withVariants, 'multi-l-black')).toBeUndefined();
  });
});

describe('findVariant', () => {
  it('trouve la combinaison exacte', () => {
    expect(findVariant(withVariants, { size: 'l', color: 'white' })?.id).toBe('multi-l-white');
  });

  it('undefined pour une combinaison qui n\'existe pas', () => {
    expect(findVariant(withVariants, { size: 'l', color: 'black' })).toBeUndefined();
  });

  it('undefined si une option manque', () => {
    expect(findVariant(withVariants, { size: 's' })).toBeUndefined();
  });
});

describe('getVariantById et hasVariants', () => {
  it('retrouve une variante par son id', () => {
    expect(getVariantById(withVariants, 'multi-s-black')?.price).toBe(1500);
  });

  it('distingue les produits simples', () => {
    expect(hasVariants(simple)).toBe(false);
    expect(hasVariants(withVariants)).toBe(true);
  });
});

/* ── Cohérence du vrai catalogue ─────────────────────────────── */

describe('catalogue', () => {
  const variantProducts = PRODUCTS.filter(hasVariants);

  it('chaque prix est positif', () => {
    for (const p of PRODUCTS) {
      expect(p.price, p.slug).toBeGreaterThan(0);
      for (const v of p.variants ?? []) expect(v.price, v.id).toBeGreaterThan(0);
    }
  });

  it('les id de variantes sont uniques dans tout le catalogue', () => {
    const ids = PRODUCTS.flatMap((p) => (p.variants ?? []).map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('un produit à variantes a des options, et inversement', () => {
    for (const p of PRODUCTS) {
      expect((p.options?.length ?? 0) > 0, p.slug).toBe(hasVariants(p));
    }
  });

  it.each(variantProducts.map((p) => [p.slug, p] as const))('%s : variantes valides', (_, p) => {
    const options = p.options ?? [];
    const seen = new Set<string>();

    for (const v of p.variants ?? []) {
      // Chaque option du produit a une valeur permise, et rien de plus
      expect(Object.keys(v.selection).sort(), v.id).toEqual(options.map((o) => o.key).sort());
      for (const o of options) expect(o.values, v.id).toContain(v.selection[o.key]);

      // Deux variantes ne peuvent pas avoir la même combinaison
      const combo = options.map((o) => v.selection[o.key]).join('|');
      expect(seen.has(combo), v.id).toBe(false);
      seen.add(combo);
    }
  });

  it.each(variantProducts.map((p) => [p.slug, p] as const))('%s : prix « à partir de » = le plus bas', (_, p) => {
    const lowest = Math.min(...(p.variants ?? []).map((v) => v.price));
    expect(p.price).toBe(lowest);
  });

  it.each(variantProducts.map((p) => [p.slug, p] as const))('%s : libellés traduits (fr et en)', (_, p) => {
    for (const locale of ['fr', 'en'] as const) {
      for (const o of p.options ?? []) {
        expect(optionLabels[locale][o.key], `${locale} optionLabels.${o.key}`).toBeTruthy();
        for (const value of o.values) {
          const label = productMessages[locale][p.slug]?.optionValues?.[o.key]?.[value];
          expect(label, `${locale} ${p.slug}.optionValues.${o.key}.${value}`).toBeTruthy();
        }
      }
    }
  });
});