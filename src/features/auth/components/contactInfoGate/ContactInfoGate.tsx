'use client';

// Emplacement : src/features/auth/components/contactInfoGate/ContactInfoGate.tsx
import styles from './ContactInfoGate.module.css';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { completeContactInfoAction, type ContactErrors } from '@/lib/users/server/contactInfo.actions';
import AddressAutocomplete from '@/shared/components/addressAutocomplete/AddressAutocomplete';
import { useIssueMessage } from '@/shared/hooks/useIssueMessage';
import { formatPhone } from '@/shared/utils/phone';

type ContactField = 'phoneNumber' | 'billingAddress';

/**
 * Fenêtre bloquante : un compte sans téléphone ou sans adresse de facturation (comptes importés du WordPress)
 * doit compléter ce qui manque, et seulement ce qui manque. Ne se ferme pas (ni Échap, ni clic à côté) ;
 * elle disparaît quand la session, rafraîchie après l'enregistrement, ne signale plus de manque.
 */
export function ContactInfoGate() {
  const { data: session, status, update } = useSession();
  const pathname = usePathname();

  const missing = status === 'authenticated' ? session.user.missingContactFields ?? [] : [];
  // Page de complétion Google : elle demande déjà ces informations
  const onCompleteProfile = pathname?.endsWith('/complete-profile');

  if (missing.length === 0 || onCompleteProfile) return null;
  return <ContactInfoDialog missing={missing} onSaved={() => update()} />;
}

function ContactInfoDialog({ missing, onSaved }: { missing: ContactField[]; onSaved: () => Promise<unknown> }) {
  const t = useTranslations('login.contactInfoGate');
  const tv = useIssueMessage('errors.validation');

  const askPhone = missing.includes('phoneNumber');
  const askBilling = missing.includes('billingAddress');

  const [phoneNumber, setPhoneNumber] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  // Suggestion d'adresse en cours de chargement : on attend avant d'enregistrer
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [isPending, startTransition] = useTransition();

  // Ouverture au montage, sans useEffect ; rouverte si le navigateur la ferme malgré tout
  const openModal = (node: HTMLDialogElement | null) => {
    if (node && !node.open) node.showModal();
  };

  const clearError = (field: ContactField) => setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resolvingAddress) return;
    setErrors({});
    startTransition(async () => {
      // Seuls les champs demandés sont envoyés ; le serveur revérifie ce qui manque en base
      const result = await completeContactInfoAction({
        ...(askPhone && { phoneNumber }),
        ...(askBilling && { billingAddress }),
      });
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      // Rafraîchit la session : missingContactFields devient vide et la fenêtre disparaît
      await onSaved();
    });
  };

  const fieldError = (field: ContactField) =>
    errors[field] ? (
      <p id={`contact-${field}-error`} className={styles.error} role="alert">
        {tv(errors[field]) || t('errorGeneric')}
      </p>
    ) : null;

  // Intro adaptée : téléphone seul, adresse seule, ou les deux
  const intro = askPhone && askBilling ? t('introBoth') : askPhone ? t('introPhone') : t('introBilling');

  return (
    <dialog
      ref={openModal}
      className={styles.dialog}
      aria-labelledby="contact-info-title"
      // Échap : la fenêtre ne doit pas se fermer
      onCancel={(e) => e.preventDefault()}
      onClose={(e) => e.currentTarget.showModal()}
    >
      <form onSubmit={handleSubmit} noValidate>
        <h2 id="contact-info-title" className={styles.title}>{t('title')}</h2>
        <p className={styles.intro}>{intro}</p>

        {askPhone && (
          <div className={styles.field}>
            <label htmlFor="contact-phone">{t('phone')} <span className={styles.required}>*</span></label>
            <input
              id="contact-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phoneNumber}
              onChange={(e) => {
                setPhoneNumber(formatPhone(e.target.value));
                clearError('phoneNumber');
              }}
              disabled={isPending}
              aria-invalid={errors.phoneNumber ? true : undefined}
              aria-describedby={errors.phoneNumber ? 'contact-phoneNumber-error' : undefined}
            />
            {fieldError('phoneNumber')}
          </div>
        )}

        {askBilling && (
          <div className={styles.field}>
            <label htmlFor="contact-billing">{t('billingAddress')} <span className={styles.required}>*</span></label>
            {/* Saisie libre, comme dans le profil : une suggestion choisie remplit le texte complet */}
            <AddressAutocomplete
              id="contact-billing"
              value={billingAddress}
              onChange={(text: string) => {
                setBillingAddress(text);
                clearError('billingAddress');
              }}
              onResolvingChange={setResolvingAddress}
              aria-invalid={!!errors.billingAddress}
            />
            <p className={styles.hint}>{t('billingHint')}</p>
            {fieldError('billingAddress')}
          </div>
        )}

        {errors.root && <p className={styles.error} role="alert">{t('errorGeneric')}</p>}

        <div className={styles.actions}>
          <button type="button" className={styles.btnLink} onClick={() => signOut()} disabled={isPending}>
            {t('logout')}
          </button>
          <button type="submit" className={styles.btnPrimary} disabled={isPending || resolvingAddress}>
            {isPending ? t('saving') : t('save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}