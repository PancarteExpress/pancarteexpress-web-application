import { useTranslations } from 'next-intl';
import type { BlockSource } from '@/lib/orders/billing';
import styles from './ServiceBlock.module.css';
import { CONTACT, telHref } from '@/shared/constants/contact';

export function ServicesBlocked({ source }: { source: BlockSource }) {
  const t = useTranslations('services.serviceBlock');
  return (
    <section className={`${styles.notice} ${styles.blocked}`} aria-labelledby="services-blocked-title">
      <span className={styles.noticeIcon} aria-hidden="true">⛔</span>
      <h1 id="services-blocked-title" className={styles.noticeTitle}>
        {t('blockedTitle')}
      </h1>
      <p className={styles.noticeText}>{t(`blocked.${source}`)}</p>
      <p className={styles.noticeNote}>{t('shopStillOpen')}</p>
      <a href={telHref(CONTACT.mainPhone)} className={styles.phone}>
        📞 {CONTACT.mainPhone}
      </a>
    </section>
  );
}