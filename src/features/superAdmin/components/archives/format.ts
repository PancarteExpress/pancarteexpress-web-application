import { useTranslations } from "next-intl";
import { formatCents } from "@/lib/pricing/money";
import { LEGACY_STATUS_KEYS } from "@/lib/archives/legacyOrder.schema";
import type { Locale } from "@/shared/constants/locales";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** Date d'une commande archivée, à l'heure de Montréal. */
export function formatLegacyDate(iso: string, locale: Locale, withTime: boolean): string {
  const key = `${locale}-${withTime}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(`${locale}-CA`, {
      dateStyle: withTime ? "long" : "medium",
      ...(withTime ? { timeStyle: "short" as const } : {}),
      timeZone: "America/Toronto",
    });
    dateFormatters.set(key, formatter);
  }
  return formatter.format(new Date(iso));
}

export function formatLegacyMoney(cents: number | null, locale: Locale): string {
  return cents == null ? "—" : formatCents(cents, locale);
}

/** Libellé traduit d'un statut WooCommerce ; un statut inconnu s'affiche tel quel. */
export function useLegacyStatusLabel(): (status: string) => string {
  const t = useTranslations("superAdmin.archives.statuses");
  return (status) => {
    const key = (LEGACY_STATUS_KEYS as Record<string, string | undefined>)[status];
    return key ? t(key) : status;
  };
}
