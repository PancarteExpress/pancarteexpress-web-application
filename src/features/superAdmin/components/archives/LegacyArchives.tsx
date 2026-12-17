"use client";

import { useState, useTransition, type SyntheticEvent } from "react";
import { useTranslations } from "next-intl";
import { useAppLocale } from "@/shared/hooks/useAppLocale";
import {
  getLegacyOrderAction,
  searchLegacyOrdersAction,
} from "@/lib/archives/server/legacyOrders.actions";
import {
  LEGACY_SEND_MAX,
  type LegacyOrderDetail,
  type LegacyOrderSummary,
} from "@/lib/archives/legacyOrder.schema";
import { LegacyOrderView } from "./LegacyOrderView";
import { SendLegacyOrdersPanel, type SentResult } from "./SendLegacyOrdersPanel";
import { formatLegacyDate, useLegacyStatusLabel } from "./format";
import styles from "./LegacyArchives.module.css";

type SearchState = { query: string; orders: LegacyOrderSummary[]; total: number };

/**
 * Archives de l'ancien site : recherche côté serveur (la table est trop grande pour le navigateur),
 * fiche de commande, et sélection de commandes à envoyer en PDF.
 * La sélection est gardée d'une recherche à l'autre.
 */
export function LegacyArchives() {
  const t = useTranslations("superAdmin.archives");
  const locale = useAppLocale();
  const statusLabel = useLegacyStatusLabel();

  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState | null>(null);
  const [order, setOrder] = useState<LegacyOrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, LegacyOrderSummary>>(new Map());
  const [isSearching, startSearch] = useTransition();
  const [isLoadingMore, startLoadMore] = useTransition();

  const isFull = selected.size >= LEGACY_SEND_MAX;

  const handleSearch = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = query.trim();
    if (text.length < 2) {
      setError(t("tooShort"));
      return;
    }
    setError(null);
    setNotice(null);
    setOrder(null);
    startSearch(async () => {
      const res = await searchLegacyOrdersAction(text);
      if (res.ok) setSearch({ query: text, orders: res.orders, total: res.total });
      else {
        setSearch(null);
        setError(res.error);
      }
    });
  };

  const loadMore = () => {
    if (!search) return;
    startLoadMore(async () => {
      const res = await searchLegacyOrdersAction(search.query, search.orders.length);
      if (res.ok) setSearch({ query: search.query, orders: [...search.orders, ...res.orders], total: res.total });
      else setError(res.error);
    });
  };

  const openOrder = async (id: string) => {
    setOpeningId(id);
    setError(null);
    try {
      const res = await getLegacyOrderAction(id);
      if (res.ok) setOrder(res.order);
      else setError(res.error);
    } catch {
      setError(t("loadError"));
    } finally {
      setOpeningId(null);
    }
  };

  const toggle = (o: LegacyOrderSummary) => {
    setNotice(null);
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(o.id)) next.delete(o.id);
      else if (next.size < LEGACY_SEND_MAX) next.set(o.id, o);
      return next;
    });
  };

  const remove = (id: string) => {
    setSelected((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  };

  const shown = search?.orders ?? [];
  const allShownSelected = shown.length > 0 && shown.every((o) => selected.has(o.id));

  const toggleAllShown = () => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (allShownSelected) shown.forEach((o) => next.delete(o.id));
      else for (const o of shown) {
        if (next.size >= LEGACY_SEND_MAX) break;
        next.set(o.id, o);
      }
      return next;
    });
  };

  // Après un envoi : « Archive envoyée » mis à jour tout de suite, sans relancer la recherche
  const handleSent = ({ notice: text, ids, sentAt, sentTo }: SentResult) => {
    const sent = new Set(ids);
    const mark = <T extends LegacyOrderSummary>(o: T): T =>
      sent.has(o.id) ? { ...o, lastSentAt: sentAt, lastSentTo: sentTo } : o;
    setNotice(text);
    setSearch((prev) => (prev ? { ...prev, orders: prev.orders.map(mark) } : prev));
    setOrder((prev) => (prev ? mark(prev) : prev));
  };

  const sendPanel = (
    <>
      {notice && (
        <p className={styles.success} role="status">
          {notice}
        </p>
      )}
      {selected.size > 0 && (
        <SendLegacyOrdersPanel
          selected={[...selected.values()]}
          onRemove={remove}
          onClear={() => setSelected(new Map())}
          onSent={handleSent}
        />
      )}
    </>
  );

  if (order) {
    return (
      <>
        {sendPanel}
        <LegacyOrderView
          order={order}
          onBack={() => setOrder(null)}
          isSelected={selected.has(order.id)}
          canSelect={!isFull}
          onToggleSelect={() => toggle(order)}
        />
      </>
    );
  }

  return (
    <>
      <form className={styles.head} onSubmit={handleSearch} role="search">
        <span className={styles.title}>{t("listTitle")}</span>
        <input
          className={styles.searchInput}
          type="search"
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className={styles.searchButton} type="submit" disabled={isSearching}>
          {isSearching ? t("searching") : t("searchButton")}
        </button>
      </form>

      {sendPanel}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {!search && !error && <p className={styles.hint}>{t("intro")}</p>}

      {search && search.orders.length === 0 && <p className={styles.hint}>{t("noResults")}</p>}

      {search && search.orders.length > 0 && (
        <>
          <p className={styles.count}>
            {search.total > search.orders.length
              ? t("shown", { shown: search.orders.length, total: search.total })
              : t("resultsCount", { total: search.total })}
            {isFull && <span className={styles.full}> · {t("send.full", { max: LEGACY_SEND_MAX })}</span>}
          </p>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.checkCell}>
                    <input
                      type="checkbox"
                      aria-label={t("selectAllShown")}
                      checked={allShownSelected}
                      disabled={!allShownSelected && isFull}
                      onChange={toggleAllShown}
                    />
                  </th>
                  <th>{t("columns.number")}</th>
                  <th>{t("columns.date")}</th>
                  <th>{t("columns.client")}</th>
                  <th>{t("columns.email")}</th>
                  <th>{t("columns.status")}</th>
                  <th>{t("columns.archive")}</th>
                </tr>
              </thead>
              <tbody>
                {search.orders.map((o) => {
                  const checked = selected.has(o.id);
                  return (
                    <tr
                      key={o.id}
                      className={`${styles.row} ${checked ? styles.selectedRow : ""}`}
                      onClick={() => openOrder(o.id)}
                    >
                      <td className={styles.checkCell} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={t("selectOrder", { number: o.orderNumber })}
                          checked={checked}
                          disabled={!checked && isFull}
                          onChange={() => toggle(o)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.linkButton}
                          disabled={openingId !== null}
                          onClick={(e) => {
                            e.stopPropagation();
                            void openOrder(o.id);
                          }}
                        >
                          {openingId === o.id ? t("order.loading") : `#${o.orderNumber}`}
                        </button>
                      </td>
                      <td>{formatLegacyDate(o.placedAt, locale, false)}</td>
                      <td>
                        {o.customerName ?? "—"}
                        {o.companyName && <span className={styles.sub}>{o.companyName}</span>}
                      </td>
                      <td className={styles.email}>{o.billingEmail ?? o.accountEmail ?? "—"}</td>
                      <td>
                        <span className={styles.status}>{statusLabel(o.status)}</span>
                      </td>
                      <td>
                        {o.lastSentAt ? (
                          <span className={styles.sent} title={o.lastSentTo ?? undefined}>
                            {t("archiveSent", { date: formatLegacyDate(o.lastSentAt, locale, false) })}
                          </span>
                        ) : (
                          <span className={styles.notSent}>{t("archiveNotSent")}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {search.orders.length < search.total && (
            <div className={styles.more}>
              <button type="button" className={styles.searchButton} onClick={loadMore} disabled={isLoadingMore}>
                {isLoadingMore ? t("loadingMore") : t("loadMore")}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
