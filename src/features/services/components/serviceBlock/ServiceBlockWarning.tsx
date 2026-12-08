'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import type { BlockSource } from '@/lib/orders/billing';
import styles from './ServiceBlock.module.css';
import { formatDate } from '@/shared/utils/date';
import { useAppLocale } from '@/shared/hooks/useAppLocale';
import { CONTACT, telHref } from '@/shared/constants/contact';

const PREFIX = 'serviceBlockWarning:';
const CHANGE_EVENT = 'serviceBlockWarning:change';

// Une clé par blocage ET par jour restant : quand le compte à rebours baisse, l'avertissement revient
const storageKey = (startsAt: string, daysLeft: number) => `${PREFIX}${startsAt}:${daysLeft}`;

function isDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false; // stockage indisponible : on affiche l'avertissement
  }
}

function dismiss(key: string) {
  try {
    // On ne garde que la clé du jour : les anciennes ne servent plus
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX) && k !== key) localStorage.removeItem(k);
    }
    localStorage.setItem(key, '1');
  } catch {
    // stockage indisponible : l'encadré se masque quand même jusqu'au rechargement
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Prévient le composant quand « OK » est cliqué (ici ou dans un autre onglet) */
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

interface ServiceBlockWarningProps {
  startsAt: string; // ISO
  daysLeft: number;
  source: BlockSource;
}

/** Blocage à venir : encadré orange au-dessus du formulaire ; « OK » le masque jusqu'au jour suivant */
export function ServiceBlockWarning({ startsAt, daysLeft, source }: ServiceBlockWarningProps) {
  const t = useTranslations('services.serviceBlock');
  const locale = useAppLocale();
  const key = storageKey(startsAt, daysLeft);

  // Serveur : jamais masqué (pas de stockage) ; navigateur : lu dans localStorage
  const dismissed = useSyncExternalStore(subscribe, () => isDismissed(key), () => false);
  if (dismissed) return null;

  const delay = t('delay', { days: daysLeft, date: formatDate(new Date(startsAt), 'long', locale) });

  return (
    <section className={`${styles.notice} ${styles.warning}`} aria-labelledby="service-block-warning-title">
      <span className={styles.noticeIcon} aria-hidden="true">⚠️</span>
      <h2 id="service-block-warning-title" className={styles.noticeTitle}>
        {t('warningTitle')}
      </h2>
      <p className={styles.noticeText}>{t(`warning.${source}`, { delay })}</p>
      <a href={telHref(CONTACT.mainPhone)} className={styles.phone}>
        📞 {CONTACT.mainPhone}
      </a>
      <div className={styles.noticeActions}>
        <button type="button" className={styles.btnOk} onClick={() => dismiss(key)}>
          {t('ok')}
        </button>
      </div>
    </section>
  );
}