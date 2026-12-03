import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { formatCents } from '@/lib/pricing/money';
import { hasVariants, type Product } from '@/lib/catalog/products';
import type { Locale } from '@/shared/constants/locales';
import { useAppLocale } from '@/shared/hooks/useAppLocale';


import styles from './Shop.module.css';
import { LocalLink } from '@/shared/components/LocalLink';

interface Props {
  product: Product;
  names: Record<Locale, string>;
}

export default function ProductCard({ product, names }: Props) {
  const t = useTranslations('shop');
  const locale = useAppLocale();
  const name = names[locale];

  return (
    <li className={styles.card}>
      <LocalLink href={`/shop/${product.slug}`} className={styles.cardLink}>
        <div className={styles.imageContainer}>
          <Image
            src={product.image}
            alt=""
            fill
            sizes="(max-width: 760px) 100vw, (max-width: 900px) 50vw, 33vw"
            style={{ objectFit: 'contain', objectPosition: 'top' }}
          />
        </div>
        <div className={styles.content}>
          <h3>{name}</h3>
          <p>
            {hasVariants(product)
              ? t('fromPrice', { price: formatCents(product.price, locale) })
              : formatCents(product.price, locale)}
          </p>
        </div>
      </LocalLink>
    </li>
  );
}