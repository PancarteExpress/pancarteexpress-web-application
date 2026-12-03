import { getTranslations } from 'next-intl/server';
import type { Product } from '@/lib/catalog/products';
import type { Locale } from '@/shared/constants/locales';
import { LocalLink } from '@/shared/components/LocalLink';
import ProductPurchase, { type PurchaseOption, type PurchaseVariant } from './ProductPurchase';
import styles from './ProductDetailsView.module.css';
import ProductGallery from './ProductGallery';


interface Props {
  product: Product;
  locale: Locale;
  names: Record<Locale, string>;
  summary: string | null;
  description: string | null;
  specs: Record<string, string>;
  additionalInfo: Record<string, string>;
  purchaseOptions: PurchaseOption[];
  purchaseVariants: PurchaseVariant[];
}

export default async function ProductDetailsView({ product, locale, names, summary, description, specs, additionalInfo = {}, purchaseOptions, purchaseVariants, }: Props) {
  const t = await getTranslations({ locale, namespace: 'shop' });
  const name = names[locale];
  const paragraphs = description ? description.split(/\n\s*\n/).filter(Boolean) : [];
  const specEntries = Object.entries(specs);
  const additionalEntries = Object.entries(additionalInfo);

  return (
    <div className={styles.mainContainer}>
      <div className={styles.hero}>
        <h3 className={styles.category}>
          {product.categories.map((c) => t(`categories.${c}`)).join(' · ')}
        </h3>
        <h1>{name}</h1>
      </div>

      <article className={styles.product}>
        <LocalLink href="/shop" className={styles.backLink}>
          ← {t('backToShop')}
        </LocalLink>

        <div className={styles.productDetails}>
          <ProductGallery
            images={[product.image, ...(product.gallery ?? [])]}
            alt={name}
            labels={{
              previous: t('previousImage'),
              next: t('nextImage'),
              showImage: t.raw('showImage') as string,
            }}
          />

          <div className={styles.info}>
            <ProductPurchase
              locale={locale}
              basePrice={product.price}
              options={purchaseOptions}
              variants={purchaseVariants}
              item={{
                productId: product.slug,
                nameFr: names.fr,
                nameEn: names.en,
                imageUrl: product.image,
              }}
              labels={{
                quantity: t('quantity'),
                decrease: t('decreaseQuantity'),
                increase: t('increaseQuantity'),
                addToCart: t('addToCartButton'),
                added: t('addedButton'),
                addedStatus: t('addedToCart', { name }),
                chooseOption: t('chooseOption'),
                clearOptions: t('clearOptions'),
                selectOptionsFirst: t('selectOptionsFirst'),
                fromPrice: t.raw('fromPrice') as string,
              }}
            />

            {(summary || specEntries.length > 0) && (
              <div className={styles.description}>
                {summary && <p>{summary}</p>}

                {specEntries.length > 0 && (
                  <dl className={styles.specs}>
                    {specEntries.map(([key, value]) => (
                      <div key={key} className={styles.specRow}>
                        <dt>{t.has(`specLabels.${key}`) ? t(`specLabels.${key}`) : key}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </div>
        </div>

        {(paragraphs.length > 0 || additionalEntries.length > 0) && (
          <div className={styles.moreDetails}>
            {paragraphs.length > 0 && (
              <section className={styles.section} aria-labelledby="product-description">
                <h2 id="product-description" className={styles.sectionTitle}>{t('descriptionTitle')}</h2>
                {paragraphs.map((text, i) => (
                  <p key={i}>{text}</p>
                ))}
              </section>
            )}

            {additionalEntries.length > 0 && (
              <section className={styles.section} aria-labelledby="product-additional">
                <h2 id="product-additional" className={styles.sectionTitle}>{t('specsTitle')}</h2>
                <dl className={styles.infoTable}>
                  {additionalEntries.map(([key, value]) => (
                    <div key={key} className={styles.infoRow}>
                      <dt>{t.has(`specLabels.${key}`) ? t(`specLabels.${key}`) : key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        )}
      </article>
    </div>
  );
}