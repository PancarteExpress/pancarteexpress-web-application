"use client";

import { Fragment, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useAppLocale } from "@/shared/hooks/useAppLocale";
import type { LegacyAddress, LegacyOrderDetail } from "@/lib/archives/legacyOrder.schema";
import { formatLegacyDate, formatLegacyMoney, useLegacyStatusLabel } from "./format";
import styles from "./LegacyArchives.module.css";

interface LegacyOrderViewProps {
  order: LegacyOrderDetail;
  onBack: () => void;
  isSelected: boolean;
  /** false quand la sélection est pleine (on peut toujours retirer celle-ci) */
  canSelect: boolean;
  onToggleSelect: () => void;
}

const URL_PATTERN = /(https?:\/\/[^\s)]+)/g;

/** Texte d'un détail : garde les retours à la ligne et rend les adresses web cliquables (pièces jointes). */
function DetailValue({ value }: { value: string }) {
  const parts = value.split(URL_PATTERN);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function addressLines(a: LegacyAddress): string[] {
  const name = [a.firstName, a.lastName].filter(Boolean).join(" ");
  const cityLine = [a.city, a.state, a.postcode].filter(Boolean).join(" ");
  return [a.company, name, a.address1, a.address2, cityLine, a.country !== "CA" ? a.country : null, a.phone, a.email]
    .filter((line): line is string => Boolean(line));
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.block}>
      <h3 className={styles.blockTitle}>{title}</h3>
      {children}
    </section>
  );
}

/** Fiche d'une commande de l'ancien site, en lecture seule (même contenu que le courriel WooCommerce). */
export function LegacyOrderView({ order, onBack, isSelected, canSelect, onToggleSelect }: LegacyOrderViewProps) {
  const t = useTranslations("superAdmin.archives.order");
  const locale = useAppLocale();
  const statusLabel = useLegacyStatusLabel();
  const money = (cents: number | null) => formatLegacyMoney(cents, locale);

  return (
    <div className={styles.order}>
      <div className={styles.orderHead}>
        <div className={styles.orderActions}>
          <button type="button" className={styles.backButton} onClick={onBack}>
            ← {t("back")}
          </button>
          <button
            type="button"
            className={isSelected ? styles.pill : styles.searchButton}
            onClick={onToggleSelect}
            disabled={!isSelected && !canSelect}
            aria-pressed={isSelected}
          >
            {isSelected ? t("unselect") : t("select")}
          </button>
        </div>
        <h2 className={styles.orderTitle}>{t("title", { number: order.orderNumber })}</h2>
        <div className={styles.pills}>
          <span className={styles.status}>{statusLabel(order.status)}</span>
          <span className={styles.pill}>{order.wasMember ? t("member") : t("guest")}</span>
          <span className={styles.pill}>{formatLegacyDate(order.placedAt, locale, true)}</span>
        </div>
        {order.accountEmail && order.accountEmail !== order.billingEmail && (
          <p className={styles.sub}>
            {t("account")} : {order.accountEmail}
          </p>
        )}
      </div>

      <Block title={t("items")}>
        {order.items.length === 0 ? (
          <p className={styles.hint}>{t("noItems")}</p>
        ) : (
          <ul className={styles.items}>
            {order.items.map((item, i) => (
              <li key={i} className={styles.item}>
                <div className={styles.itemHead}>
                  <span className={styles.itemName}>{item.name}</span>
                  <span>
                    {t("quantity")} : {item.quantity}
                  </span>
                  <span className={styles.amount}>{money(item.totalCents)}</span>
                </div>
                {item.details.length > 0 && (
                  <dl className={styles.details}>
                    {item.details.map((d, j) => (
                      <div key={j} className={styles.detail}>
                        <dt>{d.label}</dt>
                        <dd>
                          <DetailValue value={d.value} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            ))}
          </ul>
        )}
      </Block>

      <div className={styles.columns}>
        {order.billing && (
          <Block title={t("billing")}>
            <address className={styles.address}>
              {addressLines(order.billing).map((line, i) => (
                <span key={i}>{line}</span>
              ))}
            </address>
          </Block>
        )}
        {order.shipping && (
          <Block title={t("shipping")}>
            <address className={styles.address}>
              {addressLines(order.shipping).map((line, i) => (
                <span key={i}>{line}</span>
              ))}
            </address>
          </Block>
        )}
      </div>

      <Block title={t("totals")}>
        <dl className={styles.totals}>
          {order.fees.map((fee, i) => (
            <div key={i}>
              <dt>{fee.name}</dt>
              <dd>{money(fee.totalCents)}</dd>
            </div>
          ))}
          {order.shippingCents != null && order.shippingCents !== 0 && (
            <div>
              <dt>{t("shippingCost")}</dt>
              <dd>{money(order.shippingCents)}</dd>
            </div>
          )}
          <div>
            <dt>{t("taxes")}</dt>
            <dd>{money(order.taxCents)}</dd>
          </div>
          <div className={styles.grandTotal}>
            <dt>{t("total")}</dt>
            <dd>{money(order.totalCents)}</dd>
          </div>
          {order.paymentMethod && (
            <div>
              <dt>{t("payment")}</dt>
              <dd>{order.paymentMethod}</dd>
            </div>
          )}
        </dl>
      </Block>

      {order.customerNote && (
        <Block title={t("note")}>
          <p className={styles.note}>{order.customerNote}</p>
        </Block>
      )}
    </div>
  );
}
