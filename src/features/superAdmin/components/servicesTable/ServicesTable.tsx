"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ServiceStatus } from "@prisma/client";
import type { AdminOrder, AdminOrderAddress } from "@/lib/services/server/services.service";
import { SERVICE_STATUSES } from "@/lib/services/serviceStatus";
import { formatDate } from "@/shared/utils/date";
import { useAppLocale } from "@/shared/hooks/useAppLocale";
import { formatAddressNumber } from "@/lib/services/addressNumber";
import { ServiceStatusSelect } from "./ServiceStatusSelect";
import { ServiceDetailsSummary } from "@/features/services/components/servicesSummary/ServiceDetailsSummary";
import styles from "./ServicesTable.module.css";

interface ServicesTableProps {
  orders: AdminOrder[];
}

/** Nombre de services par statut, dans l'ordre des statuts */
function countStatuses(address: AdminOrderAddress): [ServiceStatus, number][] {
  return SERVICE_STATUSES.map((s): [ServiceStatus, number] => [
    s,
    address.services.filter((service) => service.status === s).length,
  ]).filter(([, count]) => count > 0);
}

export function ServicesTable({ orders }: ServicesTableProps) {
  const t = useTranslations("superAdmin");
  const locale = useAppLocale();
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const toggle = (id: string) => setOpenOrderId((current) => (current === id ? null : id));

  if (orders.length === 0) {
    return <p className={styles.empty}>{t("servicesTable.empty")}</p>;
  }

  const addressLine = (address: AdminOrderAddress) => (
    <p className={styles.addressLine}>
      <span className={styles.addressNumber}>{formatAddressNumber(address.addressNumber)}</span>
      <span className={styles.addressKind}>
        {address.kind === "civicAddress" ? t("servicesTable.residence") : t("servicesTable.terrain")}
      </span>
      <span>{address.address}</span>
    </p>
  );

  return (
    <div className={styles.orders}>
      {orders.map((order) => {
        const isOpen = openOrderId === order.id;
        const panelId = `order-details-${order.id}`;

        return (
          <article key={order.id} className={styles.order} aria-label={`#${order.orderNumber}`}>
            {/* ─── En-tête : numéro, date, client ─── */}
            <header className={styles.head}>
              <div className={styles.headInfo}>
                <span className={styles.orderNumber}>#{order.orderNumber}</span>
                <span className={styles.pill}>{formatDate(order.orderedAt, "medium", locale)}</span>
                <span className={`${styles.customerType} ${styles[order.customerType]}`}>
                  {t(`servicesTable.customerTypes.${order.customerType}`)}
                </span>
                <span className={styles.clientName}>{order.name}</span>
                <a href={`mailto:${order.email}`} className={styles.clientEmail}>{order.email}</a>
              </div>
              <button
                type="button"
                className={styles.btnDetails}
                onClick={() => toggle(order.id)}
                aria-expanded={isOpen}
                aria-controls={panelId}
              >
                {isOpen ? t("servicesTable.hideDetails") : t("servicesTable.details")}
              </button>
            </header>

            {/* ─── Résumé : une ligne par PE, et les produits ─── */}
            {!isOpen && (
              <ul className={styles.summary}>
                {order.addresses.map((address) => (
                  <li key={address.id} className={styles.summaryRow}>
                    {addressLine(address)}
                    <span className={styles.statusCounts}>
                      {countStatuses(address).map(([status, count]) => (
                        <span key={status} className={`${styles.statusChip} ${styles[`status_${status}`] ?? ""}`}>
                          {count} {t(`serviceStatuses.${status}`)}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
                {order.products.length > 0 && (
                  <li className={styles.productSummary}>
                    {t("servicesTable.productsSummary", {
                      list: order.products.map((p) => `${p.productName} ×${p.quantity}`).join(", "),
                    })}
                  </li>
                )}
              </ul>
            )}

            {/* ─── Détails ─── */}
            {isOpen && (
              <div id={panelId} className={styles.details}>
                {/* Facturation figée à la commande */}
                <dl className={styles.billing}>
                  {order.billedToEmail && (<><dt>{t("servicesTable.billedTo")}</dt><dd>{order.billedToEmail}</dd></>)}
                  {order.companyName && (<><dt>{t("servicesTable.companyName")}</dt><dd>{order.companyName}</dd></>)}
                  {order.billingAddress && (<><dt>{t("servicesTable.billingAddress")}</dt><dd>{order.billingAddress}</dd></>)}
                  {order.additionalInfo && (<><dt>{t("servicesTable.additionalInfo")}</dt><dd>{order.additionalInfo}</dd></>)}
                </dl>

                {order.products.length > 0 && (
                  <section className={styles.block}>
                    <h4>{t("servicesTable.products")}</h4>
                    <ul className={styles.products}>
                      {order.products.map((p) => (
                        <li key={p.id}>{p.productName} ×{p.quantity}</li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className={styles.block}>
                  <h4>{t("servicesTable.services")}</h4>
                  {order.addresses.map((address) => (
                    <div key={address.id} className={styles.address}>
                      {addressLine(address)}
                      <p className={styles.delay}>
                        <strong>{t("servicesTable.delay")} :</strong> {address.delay}
                      </p>
                      {address.description && <p className={styles.terrainDescription}>{address.description}</p>}

                      {address.additionalInfo && (
                        <p className={styles.terrainDescription}>
                          <strong>{t("servicesTable.additionalInfo")} :</strong> {address.additionalInfo}
                        </p>
                      )}

                      {address.services.map((service) => {
                        const label = `${formatAddressNumber(address.addressNumber)} · ${t(`serviceTypes.${service.type}`)}`;
                        return (
                          <div key={service.id} className={styles.service}>
                            <div className={styles.serviceHead}>
                              <strong>{t(`serviceTypes.${service.type}`)}</strong>
                              <ServiceStatusSelect
                                serviceId={service.id}
                                label={label}
                                status={service.status}
                                className={styles.statusSelect}
                              />
                            </div>
                            <ServiceDetailsSummary type={service.type} details={service.details} />
                          </div>
                        );
                      })}

                      {/* Fichiers en dernier : ouverts par /api/attachments/[id] (superAdmin) */}
                      <div className={styles.files}>
                        <strong>{t("servicesTable.attachments")} :</strong>{" "}
                        {address.attachments.length === 0 ? (
                          "—"
                        ) : (
                          <ul className={styles.attachments}>
                            {address.attachments.map((a) => (
                              <li key={a.id}>
                                <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer">
                                  {a.fileName}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}