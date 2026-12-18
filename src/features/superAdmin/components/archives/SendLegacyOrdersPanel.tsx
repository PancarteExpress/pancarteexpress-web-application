"use client";

import { useId, useMemo, useState, useTransition, type SyntheticEvent } from "react";
import { useTranslations } from "next-intl";
import { sendLegacyOrdersAction } from "@/lib/archives/server/legacyOrders.actions";
import { LEGACY_SEND_MAX, type LegacyOrderSummary } from "@/lib/archives/legacyOrder.schema";
import styles from "./LegacyArchives.module.css";

export type SentResult = { notice: string; ids: string[]; sentAt: string; sentTo: string };

interface SendLegacyOrdersPanelProps {
  selected: LegacyOrderSummary[];
  onRemove: (id: string) => void;
  onClear: () => void;
  /** Appelé après un envoi réussi (le panneau disparaît ensuite, la sélection étant vidée) */
  onSent: (result: SentResult) => void;
}

type Status = { kind: "error"; text: string } | null;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Envoi des commandes sélectionnées, en un PDF, à une adresse saisie par le superAdmin. Confirmation avant l'envoi. */
export function SendLegacyOrdersPanel({ selected, onRemove, onClear, onSent }: SendLegacyOrdersPanelProps) {
  const t = useTranslations("superAdmin.archives.send");
  const ids = useId();

  const [email, setEmail] = useState("");
  const [locale, setLocale] = useState<"fr" | "en">("fr");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [isSending, startSending] = useTransition();

  // Adresses des commandes choisies, proposées en un clic (3 au plus)
  const suggestions = useMemo(() => {
    const set = new Set<string>();
    for (const o of selected) {
      for (const e of [o.billingEmail, o.accountEmail]) if (e) set.add(e);
      if (set.size >= 3) break;
    }
    return [...set].slice(0, 3);
  }, [selected]);

  const trimmedEmail = email.trim();
  const emailValid = EMAIL_PATTERN.test(trimmedEmail);

  const handleSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus(null);
    if (!emailValid) {
      setStatus({ kind: "error", text: t("invalidEmail") });
      return;
    }
    setConfirming(true);
  };

  const send = () => {
    startSending(async () => {
      try {
        const res = await sendLegacyOrdersAction({
          ids: selected.map((o) => o.id),
          email: trimmedEmail,
          locale,
          message: message.trim() || undefined,
        });
        if (res.ok) {
          onSent({
            notice: t("sent", { count: res.count, email: trimmedEmail }),
            ids: selected.map((o) => o.id),
            sentAt: res.sentAt,
            sentTo: trimmedEmail,
          });
          onClear();
        } else {
          setStatus({ kind: "error", text: res.error });
        }
      } catch {
        setStatus({ kind: "error", text: t("failed") });
      } finally {
        setConfirming(false);
      }
    });
  };

  return (
    <section className={styles.sendPanel} aria-labelledby={`${ids}-title`}>
      <div className={styles.sendHead}>
        <h3 id={`${ids}-title`} className={styles.blockTitle}>
          {t("title", { count: selected.length, max: LEGACY_SEND_MAX })}
        </h3>
        <button type="button" className={styles.backButton} onClick={onClear} disabled={isSending}>
          {t("clear")}
        </button>
      </div>

      <ul className={styles.chips}>
        {selected.map((o) => (
          <li key={o.id} className={styles.chip}>
            #{o.orderNumber}
            <button
              type="button"
              className={styles.chipRemove}
              aria-label={t("remove", { number: o.orderNumber })}
              onClick={() => onRemove(o.id)}
              disabled={isSending}
            >
              ×
            </button>
          </li>
        ))}
      </ul>

      <form className={styles.sendForm} onSubmit={handleSubmit} noValidate>
        <label className={styles.field}>
          <span>{t("email")}</span>
          <input
            className={styles.searchInput}
            type="email"
            autoComplete="off"
            value={email}
            maxLength={254}
            onChange={(e) => {
              setEmail(e.target.value);
              setConfirming(false);
            }}
            aria-invalid={status?.kind === "error" && !emailValid}
          />
        </label>

        {suggestions.length > 0 && (
          <div className={styles.suggestions}>
            <span>{t("suggestions")}</span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                className={styles.pill}
                onClick={() => {
                  setEmail(s);
                  setConfirming(false);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <fieldset className={styles.languages}>
          <legend>{t("language")}</legend>
          {(["fr", "en"] as const).map((l) => (
            <label key={l}>
              <input type="radio" name={`${ids}-locale`} checked={locale === l} onChange={() => setLocale(l)} />{" "}
              {t(`languages.${l}`)}
            </label>
          ))}
        </fieldset>

        <label className={styles.field}>
          <span>{t("message")}</span>
          <textarea
            className={styles.textarea}
            rows={3}
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>

        {!confirming ? (
          <button type="submit" className={styles.searchButton} disabled={isSending}>
            {t("submit")}
          </button>
        ) : (
          <div className={styles.confirm} role="alert">
            <p>{t("confirm", { count: selected.length, email: trimmedEmail })}</p>
            <div className={styles.confirmActions}>
              <button type="button" className={styles.searchButton} onClick={send} disabled={isSending}>
                {isSending ? t("sending") : t("confirmButton")}
              </button>
              <button type="button" className={styles.backButton} onClick={() => setConfirming(false)} disabled={isSending}>
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
      </form>

      {status && (
        <p className={styles.error} role="alert">
          {status.text}
        </p>
      )}
    </section>
  );
}
