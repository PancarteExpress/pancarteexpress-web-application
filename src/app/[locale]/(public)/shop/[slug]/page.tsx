import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PRODUCTS } from '@/lib/catalog/products';
import type { Locale } from '@/shared/constants/locales';
import ProductDetailsView from '@/features/shop/components/ProductDetailsView';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

// Un produit inconnu ou désactivé donne une 404, sans page générée à la demande
export const dynamicParams = false;

function getActiveProduct(slug: string) {
  return PRODUCTS.find((p) => p.slug === slug && p.isActive);
}

// Les langues viennent du generateStaticParams du layout [locale]
export function generateStaticParams() {
  return PRODUCTS.filter((p) => p.isActive).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = getActiveProduct(slug);
  if (!product) return {};

  const t = await getTranslations({ locale, namespace: 'products' });
  const tShop = await getTranslations({ locale, namespace: 'shop' });
  const description = t.has(`${slug}.description`) ? t(`${slug}.description`).replace(/\s+/g, ' ').trim() : undefined;
  const path = `/shop/${slug}`;

  return {
    title: `${t(`${slug}.name`)} | ${tShop('title')}`,
    ...(description && {
      description: description.length > 160 ? `${description.slice(0, 157)}…` : description,
    }),
    alternates: {
      canonical: `/${locale}${path}`,
      languages: { fr: `/fr${path}`, en: `/en${path}` },
    },
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const product = getActiveProduct(slug);
  if (!product) notFound();

  // Le panier garde le nom dans les deux langues
  const [tFr, tEn] = await Promise.all([
    getTranslations({ locale: 'fr', namespace: 'products' }),
    getTranslations({ locale: 'en', namespace: 'products' }),
  ]);
  const t = locale === 'en' ? tEn : tFr;

  const summary = t.has(`${slug}.summary`) ? t(`${slug}.summary`) : null;
  const description = t.has(`${slug}.description`) ? t(`${slug}.description`) : null;
  const specs = t.has(`${slug}.specs`) ? (t.raw(`${slug}.specs`) as Record<string, string>) : {};
  const additionalInfo = t.has(`${slug}.additionalInfo`) ? (t.raw(`${slug}.additionalInfo`) as Record<string, string>) : {};
  const tShop = await getTranslations({ locale, namespace: 'shop' });

  const optionLabel = (tr: typeof tFr, key: string, value: string) =>
    tr(`${slug}.optionValues.${key}.${value}`);

  const purchaseOptions = (product.options ?? []).map((o) => ({
    key: o.key,
    label: tShop(`optionLabels.${o.key}`),
    values: o.values.map((value) => ({ value, label: optionLabel(t, o.key, value) })),
  }));

  const purchaseVariants = (product.variants ?? []).map((v) => ({
    id: v.id,
    selection: v.selection,
    price: v.price,
    description: t.has(`${slug}.variantDescriptions.${v.id}`) ? t(`${slug}.variantDescriptions.${v.id}`) : null,
    // Libellés des deux langues : gardés dans le panier
    labelFr: (product.options ?? []).map((o) => optionLabel(tFr, o.key, v.selection[o.key])).join(', '),
    labelEn: (product.options ?? []).map((o) => optionLabel(tEn, o.key, v.selection[o.key])).join(', '),
  }));
  return (
    <ProductDetailsView
      product={product}
      locale={locale as Locale}
      names={{ fr: tFr(`${slug}.name`), en: tEn(`${slug}.name`) }}
      summary={summary}
      description={description}
      specs={specs}
      additionalInfo={additionalInfo}
      purchaseOptions={purchaseOptions}
      purchaseVariants={purchaseVariants}
    />
  );
}