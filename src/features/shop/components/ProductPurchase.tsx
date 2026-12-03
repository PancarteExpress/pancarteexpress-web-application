'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { FaCheck, FaMinus, FaPlus, FaShoppingCart } from 'react-icons/fa';
import { useCartStore } from '@/features/cart/store/cartStore';
import type { NewProductItem } from '@/features/cart/types/cart';
import { formatCents } from '@/lib/pricing/money';
import { MAX_QUANTITY } from '@/lib/orders/constants';
import type { Locale } from '@/shared/constants/locales';
import styles from './ProductDetailsView.module.css';

const MIN_QTY = 1;
const CONFIRMATION_MS = 2500;

export interface PurchaseOption {
  key: string;
  label: string;
  values: { value: string; label: string }[];
}

export interface PurchaseVariant {
  id: string;
  selection: Readonly<Record<string, string>>;
  price: number;
  description: string | null;
  labelFr: string;
  labelEn: string;
}

interface Props {
  locale: Locale;
  /** Prix du produit simple, ou prix « à partir de » d'un produit à variantes */
  basePrice: number;
  options: PurchaseOption[];
  variants: PurchaseVariant[];
  item: Omit<NewProductItem, 'quantity' | 'unitPrice' | 'variantId' | 'variantLabelFr' | 'variantLabelEn'>;
  labels: {
    quantity: string;
    decrease: string;
    increase: string;
    addToCart: string;
    added: string;
    addedStatus: string;
    chooseOption: string;
    clearOptions: string;
    selectOptionsFirst: string;
    /** Ex. « À partir de {price} » */
    fromPrice: string;
  };
}

const clamp = (n: number) => Math.min(MAX_QUANTITY, Math.max(MIN_QTY, n));

export default function ProductPurchase({ locale, basePrice, options, variants, item, labels }: Props) {
  const addProduct = useCartStore((s) => s.addProduct);
  const idPrefix = useId();
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [input, setInput] = useState('1');
  const [added, setAdded] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  const hasOptions = options.length > 0;
  const isComplete = options.every((o) => selection[o.key]);
  const variant = hasOptions && isComplete
    ? variants.find((v) => options.every((o) => v.selection[o.key] === selection[o.key]))
    : undefined;

  // Produit simple : toujours achetable ; à options : seulement si la combinaison existe
  const canBuy = !hasOptions || variant !== undefined;
  const quantity = clamp(Number.parseInt(input, 10) || MIN_QTY);

  // Une valeur est proposée seulement si elle mène à une variante existante avec les autres choix déjà faits
  const isAvailable = (key: string, value: string) =>
    variants.some(
      (v) =>
        v.selection[key] === value &&
        options.every((o) => o.key === key || !selection[o.key] || v.selection[o.key] === selection[o.key]),
    );

  const priceText = variant
    ? formatCents(variant.price, locale)
    : hasOptions
      ? labels.fromPrice.replace('{price}', formatCents(basePrice, locale))
      : formatCents(basePrice, locale);

  const handleChange = (value: string) => {
    if (/^\d{0,2}$/.test(value)) setInput(value);
  };

  const step = (delta: number) => setInput(String(clamp(quantity + delta)));

  const handleAdd = () => {
    if (!canBuy) return;
    addProduct({
      ...item,
      unitPrice: variant?.price ?? basePrice,
      quantity,
      ...(variant && { variantId: variant.id, variantLabelFr: variant.labelFr, variantLabelEn: variant.labelEn }),
    });
    setInput(String(quantity));
    setAdded(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setAdded(false), CONFIRMATION_MS);
  };

  return (
    <div className={styles.purchase}>
      <p className={styles.price}>{priceText}</p>

      {hasOptions && (
        <div className={styles.options}>
          {options.map((o) => {
            const selectId = `${idPrefix}-${o.key}`;
            return (
              <div key={o.key} className={styles.optionRow}>
                <label htmlFor={selectId} className={styles.optionLabel}>{o.label}</label>
                <select
                  id={selectId}
                  className={styles.optionSelect}
                  value={selection[o.key] ?? ''}
                  onChange={(e) => setSelection((s) => ({ ...s, [o.key]: e.target.value }))}
                >
                  <option value="">{labels.chooseOption}</option>
                  {o.values.map((v) => (
                    <option key={v.value} value={v.value} disabled={!isAvailable(o.key, v.value)}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {Object.keys(selection).length > 0 && (
            <button type="button" className={styles.clearOptions} onClick={() => setSelection({})}>
              {labels.clearOptions}
            </button>
          )}

          {variant?.description && <p className={styles.variantDescription}>{variant.description}</p>}
        </div>
      )}

      <div className={styles.purchaseActions}>
        <div className={styles.quantity}>
          <button
            type="button"
            className={styles.qtyButton}
            onClick={() => step(-1)}
            disabled={quantity <= MIN_QTY}
            aria-label={labels.decrease}
          >
            <FaMinus size={12} aria-hidden="true" />
          </button>
          <input
            className={styles.qtyInput}
            type="text"
            inputMode="numeric"
            value={input}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => setInput(String(quantity))}
            aria-label={labels.quantity}
          />
          <button
            type="button"
            className={styles.qtyButton}
            onClick={() => step(1)}
            disabled={quantity >= MAX_QUANTITY}
            aria-label={labels.increase}
          >
            <FaPlus size={12} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleAdd}
          disabled={!canBuy}
          title={canBuy ? undefined : labels.selectOptionsFirst}
          className={`${styles.addButton} ${added ? styles.addButtonAdded : ''}`}
        >
          {added ? <FaCheck size={16} aria-hidden="true" /> : <FaShoppingCart size={16} aria-hidden="true" />}
          <span>{added ? labels.added : labels.addToCart}</span>
        </button>
      </div>

      {!canBuy && <p className={styles.optionHint}>{labels.selectOptionsFirst}</p>}

      <span role="status" className={styles.srOnly}>
        {added ? labels.addedStatus : ''}
      </span>
    </div>
  );
}