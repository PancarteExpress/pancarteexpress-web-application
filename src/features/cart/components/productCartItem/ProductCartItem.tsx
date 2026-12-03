'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { TiDeleteOutline } from 'react-icons/ti';
import { formatCents } from '@/lib/pricing/money';
import { getProductBySlug } from '@/lib/catalog/catalog';
import { getUnitPrice } from '@/lib/catalog/products';
import type { ProductCartItem as ProductCartItemType } from '../../types/cart';
import QuantityStepper from '../quantityStepper/QuantityStepper';
import styles from './ProductCartItem.module.css';

interface Props {
  item: ProductCartItemType;
  locale: 'fr' | 'en';
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
}

export default function ProductCartItem({ item, locale, onQuantityChange, onRemove }: Props) {
  const t = useTranslations('cart');
  const name = locale === 'en' ? item.nameEn || item.nameFr : item.nameFr;
  const variantLabel = locale === 'en' ? item.variantLabelEn || item.variantLabelFr : item.variantLabelFr;
  const fullName = variantLabel ? `${name} (${variantLabel})` : name;

  // Prix et image actuels du catalogue, comme au checkout ; undefined si le produit ou la variante n'existe plus
  const product = getProductBySlug(item.productId);
  const unitPrice = product ? getUnitPrice(product, item.variantId) : undefined;
  const available = unitPrice !== undefined;
  const imageUrl = product?.image ?? item.imageUrl;

  return (
    <article className={`${styles.row} ${available ? '' : styles.unavailableRow}`}>
      <div className={styles.image}>
        {imageUrl ? (
          <Image src={imageUrl} alt={fullName} fill sizes="72px" style={{ objectFit: 'contain' }} />
        ) : (
          <span aria-hidden="true">—</span>
        )}
      </div>

      <div>
        <p className={styles.name}>{name}</p>
        {variantLabel && <p className={styles.variant}>{variantLabel}</p>}
        {available ? (
          <p className={styles.unit}>{t('unitPrice', { price: formatCents(unitPrice, locale) })}</p>
        ) : (
          <p className={styles.unavailable} role="alert">{t('productUnavailable')}</p>
        )}
      </div>

      {available ? (
        <QuantityStepper value={item.quantity} onChange={onQuantityChange} label={t('quantityOf', { name: fullName })} />
      ) : (
        <span aria-hidden="true" />
      )}

      <p className={styles.lineTotal}>{available ? formatCents(unitPrice * item.quantity, locale) : '—'}</p>

      <button
        type="button"
        className={styles.remove}
        onClick={onRemove}
        aria-label={t('removeProduct', { name: fullName })}
      >
        <TiDeleteOutline size={22} aria-hidden="true" />
      </button>
    </article>
  );
}