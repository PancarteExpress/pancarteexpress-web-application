'use client';

import { useTranslations } from 'next-intl';
import { MAX_ADDITIONAL_INFO } from '@/lib/orders/constants';
import { useAddressStore } from '@/features/services/store/addressStore';
import type { Address } from '@/features/services/types/address';
import { TextField } from '@/features/services/components/fields';
import styles from './additionalInfo.module.css';

/** Précisions du client pour ce numéro PE : notes OptimoRoute (avant **VOIR PHOTO**) et courriels */
export function AdditionalInfoField({ address }: { address: Address }) {
  const t = useTranslations('services.additionalInfo');
  const setAdditionalInfo = useAddressStore((s) => s.setAdditionalInfo);

  return (
    <section className={styles.section}>
      <TextField
        label={t('title')}
        hint={t('hint')}
        value={address.additionalInfo ?? ''}
        onChange={(text) => setAdditionalInfo(address.id, text)}
        maxLength={MAX_ADDITIONAL_INFO}
        multiline
        rows={4}
      />
    </section>
  );
}