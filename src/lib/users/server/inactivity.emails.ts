import 'server-only';
import type { Locale } from '@prisma/client';
import { sendEmail, INTERNAL_EMAIL, CUSTOMER_REPLY_TO } from '@/lib/email/sendEmail';
import { renderTextEmail } from '@/lib/email/renderTextEmail';
import { CONTACT } from '@/shared/constants/contact';
import { SITE_URL } from '@/lib/siteUrl';

const TEXT = {
  fr: {
    title: 'Votre compte Pancarte Express sera supprimé',
    greeting: (firstName: string | null) => `Bonjour${firstName ? ` ${firstName}` : ''},`,
    inactive: "Vous ne vous êtes pas connecté à votre compte Pancarte Express depuis près d'un an.",
    deletion: (date: string) =>
      `Sans visite de votre part, votre compte sera supprimé le ${date}, avec vos informations de profil et vos adresses enregistrées.`,
    keep: 'Pour garder votre compte, il suffit de vous connecter :',
    contact: `Pour toute question : ${CONTACT.mainPhone} · ${CONTACT.infoEmail}`,
  },
  en: {
    title: 'Your Pancarte Express account will be deleted',
    greeting: (firstName: string | null) => `Hello${firstName ? ` ${firstName}` : ''},`,
    inactive: "You haven't signed in to your Pancarte Express account for almost a year.",
    deletion: (date: string) =>
      `If you don't visit, your account will be deleted on ${date}, along with your profile information and saved addresses.`,
    keep: 'To keep your account, simply sign in:',
    contact: `Questions? ${CONTACT.mainPhone} · ${CONTACT.infoEmail}`,
  },
} satisfies Record<Locale, unknown>;

function formatDate(date: Date, locale: Locale): string {
  const formatted = new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    dateStyle: 'long',
    timeZone: 'America/Toronto',
  }).format(date);
  // « 1 janvier » → « 1er janvier »
  return locale === 'fr' ? formatted.replace(/^1 /, '1er ') : formatted;
}

export interface InactivityWarning {
  email: string;
  firstName: string | null;
  locale: Locale;
  deletionDate: Date;
}

/** Avertit le membre 30 jours avant la suppression de son compte. Lève en cas d'échec. */
export async function sendInactivityWarningEmail(warning: InactivityWarning): Promise<void> {
  const t = TEXT[warning.locale];
  const sections = [
    [t.greeting(warning.firstName)],
    [t.inactive, t.deletion(formatDate(warning.deletionDate, warning.locale))],
    [t.keep, `${SITE_URL}/${warning.locale}/login`],
    [t.contact],
  ];
  await sendEmail({
    to: warning.email,
    replyTo: CUSTOMER_REPLY_TO,
    subject: `${t.title} | Pancarte Express`,
    text: [...sections, ['Pancarte Express']].map((l) => l.join('\n')).join('\n\n'),
    html: await renderTextEmail({ title: t.title, sections, locale: warning.locale }),
  });
}

export interface InactiveAccountsSummary {
  warned: string[];
  deleted: string[];
  skipped: { email: string; reason: string }[];
}

/** Résumé interne du passage du cron (en français). Ne lève jamais. */
export async function sendInactiveAccountsSummary(summary: InactiveAccountsSummary): Promise<void> {
  const title = 'Comptes inactifs : résumé du jour';
  const sections = [
    [`Avertis (suppression dans 30 jours) : ${summary.warned.length}`, ...summary.warned.map((e) => `- ${e}`)],
    [`Supprimés : ${summary.deleted.length}`, ...summary.deleted.map((e) => `- ${e}`)],
    [
      `Non supprimés (à traiter dans /admin) : ${summary.skipped.length}`,
      ...summary.skipped.map((s) => `- ${s.email} : ${s.reason}`),
    ],
  ];
  try {
    await sendEmail({
      to: INTERNAL_EMAIL,
      subject: `[Comptes inactifs] ${summary.deleted.length} supprimé(s), ${summary.warned.length} averti(s)`,
      text: sections.map((l) => l.join('\n')).join('\n\n'),
      html: await renderTextEmail({ title, sections, locale: 'fr' }),
    });
  } catch (err) {
    console.error('[inactive-accounts] Échec du résumé interne', err);
  }
}