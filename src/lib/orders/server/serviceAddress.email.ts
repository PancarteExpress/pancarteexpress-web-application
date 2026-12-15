import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sendEmail, INTERNAL_EMAIL, CUSTOMER_REPLY_TO } from '@/lib/email/sendEmail';
import { renderTextEmail } from '@/lib/email/renderTextEmail';
import type { EmailLine } from '@/lib/email/templates/TextEmail';
import { servicesTranslator, type LooseTranslator } from '@/lib/i18n/looseTranslator';
import type { Locale } from '@/shared/constants/locales';
import { formatServiceDate } from '@/lib/orders/serviceDelay';
import { attachmentEmailLines } from '@/lib/attachments/server/attachmentEmailLines';
import { formatAddressNumber } from '@/lib/services/addressNumber';
import { describeServiceDetailsText, LINE_MARKS, stripMarks } from '@/features/services/utils/serviceDetailsText';
import { CONFIRMED_ORDER_WHERE } from '@/lib/orders/constants';
import { CONTACT } from '@/shared/constants/contact';

/*
 * Courriel par numéro PE (une adresse de service), avec le détail complet de chacun de ses services.
 * Deux versions :
 * - interne : toujours en français, avec les coordonnées du client et son type (membre / invité) ;
 * - client : dans la langue de la commande, sans ses propres coordonnées, avec ses pièces jointes.
 * Le reçu de la commande, lui, ne liste que les numéros et les types.
 */

export type EmailAudience = 'internal' | 'client';

const addressSelect = {
  id: true,
  addressNumber: true,
  kind: true,
  streetNumber: true,
  streetName: true,
  apartment: true,
  postalCode: true,
  description: true,
  nearbyAddress: true,
  city: true,
  delay: true,
  requestedDate: true,
  additionalInfo: true,
  internalEmailSentAt: true,
  clientEmailSentAt: true,
  services: { orderBy: { id: 'asc' }, select: { type: true, details: true } },
  attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, fileName: true } },
  serviceRequest: {
    select: {
      requestType: true,
      order: {
        select: {
          orderNumber: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          locale: true,
          placedAsGuest: true,
          billedToEmail: true,
          companyName: true,
          billingAddress: true,
          billedTo: { select: { firstName: true, lastName: true, phoneNumber: true } },
        },
      },
    },
  },
} satisfies Prisma.ServiceAddressSelect;

type EmailAddress = Prisma.ServiceAddressGetPayload<{ select: typeof addressSelect }>;
type EmailOrder = EmailAddress['serviceRequest']['order'];

/** Clés des libellés du courriel (messages/{fr,en}/services.json → emails.serviceAddress) */
const K = 'emails.serviceAddress';

/** Interne : français ; client : langue du checkout */
function localeFor(a: EmailAddress, audience: EmailAudience): Locale {
  if (audience === 'internal') return 'fr';
  return a.serviceRequest.order.locale === 'en' ? 'en' : 'fr';
}

function addressLines(a: EmailAddress, t: LooseTranslator): string[] {
  if (a.kind === 'civicAddress') {
    const street = [a.streetNumber, a.streetName].filter(Boolean).join(' ');
    const apt = a.apartment ? t(`${K}.apartment`, { apartment: a.apartment }) : '';
    const postal = a.postalCode ? ` ${a.postalCode}` : '';
    return [t(`${K}.address`, { address: `${street}${apt}, ${a.city}${postal}` })];
  }
  return [
    t(`${K}.terrain`, { description: a.description ?? '—' }),
    t(`${K}.city`, { city: a.city }),
    ...(a.nearbyAddress ? [t(`${K}.nearby`, { address: a.nearbyAddress })] : []),
  ];
}

/** Rue et ville, pour le sujet */
function shortAddress(a: EmailAddress, t: LooseTranslator): string {
  if (a.kind === 'civicAddress') return `${[a.streetNumber, a.streetName].filter(Boolean).join(' ')}, ${a.city}`;
  return t(`${K}.terrainShort`, { city: a.city });
}

/** Ex. « Urgence 12 h », « Le mardi 13 octobre 2026 », « On Tuesday, October 13, 2026 » ; null = grand format */
function formatDelay(a: EmailAddress, t: LooseTranslator, locale: Locale): string {
  if (a.delay === null) return t(`${K}.delays.none`);
  if (a.delay === 'specificDate') {
    return a.requestedDate
      ? t(`${K}.delays.specificDate`, { date: formatServiceDate(a.requestedDate, locale === 'en' ? 'en-CA' : 'fr-CA') })
      : t(`${K}.delays.specificDateUnknown`);
  }
  return t(`${K}.delays.${a.delay}`);
}

/**
 * Ligne de détail marquée → ligne du courriel HTML :
 * titre de bloc (souligné au premier niveau, gras ensuite), « Libellé : » en gras, sinon texte simple.
 */
function toEmailLine(line: string): EmailLine {
  const body = line.trimStart();
  const indent = (line.length - body.length) / 2;
  if (body.startsWith(LINE_MARKS.heading)) {
    return { kind: 'heading', level: indent === 0 ? 2 : 3, text: body.slice(LINE_MARKS.heading.length), indent };
  }
  const mark = body.indexOf(LINE_MARKS.label);
  if (mark >= 0) {
    const rest = body.slice(mark + LINE_MARKS.label.length);
    // Le séparateur « : » reste en gras avec le libellé
    const separator = rest.match(/^\s*:\s?/)?.[0] ?? '';
    return { kind: 'pair', label: `${body.slice(0, mark)}${separator}`, value: rest.slice(separator.length), indent };
  }
  return line;
}

/**
 * Facturation (courriel interne seulement) : la personne facturée, comme dans l'ancien WordPress.
 * Membre facturé à son admin → l'admin (son compte, s'il existe encore) ; sinon → le client de la commande.
 */
function billingLines(order: EmailOrder): string[] {
  const billedToOther = Boolean(order.billedToEmail && order.billedToEmail !== order.email);
  const payer = billedToOther ? order.billedTo : null;

  const name = billedToOther
    ? payer ? `${payer.firstName} ${payer.lastName}`.trim() : null
    : `${order.firstName} ${order.lastName}`.trim();
  const phone = billedToOther ? payer?.phoneNumber ?? null : order.phone;
  const email = billedToOther ? order.billedToEmail : order.email;

  return [
    ...(billedToOther ? ['Facturé à l\'administrateur de l\'équipe'] : []),
    ...(order.companyName ? [`Entreprise : ${order.companyName}`] : []),
    ...(name ? [`Nom : ${name}`] : []),
    ...(order.billingAddress ? [`Adresse : ${order.billingAddress}`] : []),
    ...(phone ? [`Téléphone : ${phone}`] : []),
    ...(email ? [`Courriel : ${email}`] : []),
  ];
}

/** Sujet, titre et sections du courriel d'un numéro PE, pour l'équipe ou pour le client (exporté pour les tests) */
export function buildServiceAddressEmail(a: EmailAddress, audience: EmailAudience = 'internal') {
  const locale = localeFor(a, audience);
  const t = servicesTranslator(locale);
  const { requestType, order } = a.serviceRequest;
  const number = formatAddressNumber(a.addressNumber);
  const types = a.services.map((s) => t(`serviceTypes.${s.type}`)).join(', ');

  const orderSection = [
    t(`${K}.orderNumber`, { number: order.orderNumber }),
    t(`${K}.requestType`, { type: t(`requestTypes.${requestType}`) }),
  ];
  const addressSection = [...addressLines(a, t), t(`${K}.delay`, { delay: formatDelay(a, t, locale) })];

  const sections =
    audience === 'internal'
      ? [
          // Type de client, comme dans le courriel de la commande ; figé à la commande
          [order.placedAsGuest ? t('emails.guestClient') : t('emails.memberClient'), ...orderSection],
          [`Client : ${order.firstName} ${order.lastName}`, `Courriel : ${order.email}`, `Téléphone : ${order.phone ?? '—'}`],
          addressSection,
        ]
      : [[t(`${K}.clientIntro`)], orderSection, addressSection];

  // Services : lignes marquées, mises en forme dans le HTML et nettoyées pour le texte brut
  const unreadable = audience === 'internal' ? 'Détails illisibles : voir la base de données.' : t(`${K}.unreadableClient`);
  const serviceSections = a.services.map((s) => ({
    title: t(`serviceTypes.${s.type}`).toUpperCase(),
    lines: describeServiceDetailsText(s.type, s.details, t, locale, { marked: true }) ?? [unreadable],
  }));

  // Précisions du client pour ce numéro PE : dans les deux courriels, une ligne par ligne saisie
  const infoLines = (a.additionalInfo ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const infoTitle = t(`${K}.additionalInfo`);

  // Liens signés : ouverts sans connexion pendant 30 jours (le client en est averti)
  const files = a.attachments.length > 0 ? attachmentEmailLines(t(`${K}.attachments`), 1, [{ files: a.attachments }]) : null;
  const validity = audience === 'client' ? ['', t(`${K}.attachmentsValidity`)] : [];

  // Interne : facturation à la fin (le reçu de la commande n'est pas toujours envoyé)
  const billing = audience === 'internal' ? billingLines(order) : [];

  // Interne : nom du client en tête, pour repérer la demande dans la boîte de réception
  const client = `${order.firstName} ${order.lastName}`.trim();
  const prefix = audience === 'internal' && client ? `${client} - ` : '';

  return {
    subject: `${prefix}[${number}] ${types} — ${shortAddress(a, t)}`,
    title: `${prefix}${number} — ${types}`,
    locale,
    sections: [
      ...sections,
      ...serviceSections.map((s) => [s.title, ...s.lines.map(stripMarks)]),
      ...(infoLines.length > 0 ? [[infoTitle, ...infoLines]] : []),
      ...(files ? [[...files.text, ...validity]] : []),
      ...(billing.length > 0 ? [['FACTURATION', ...billing]] : []),
    ],
    htmlSections: [
      ...sections,
      ...serviceSections.map((s): EmailLine[] => [{ kind: 'heading', level: 1, text: s.title }, ...s.lines.map(toEmailLine)]),
      ...(infoLines.length > 0 ? [[{ kind: 'heading', level: 1, text: infoTitle } as EmailLine, ...infoLines]] : []),
      ...(files ? [[...files.html, ...validity]] : []),
      ...(billing.length > 0 ? [[{ kind: 'heading', level: 1, text: 'FACTURATION' } as EmailLine, ...billing]] : []),
    ],
  };
}

/** Envoie une version du courriel et enregistre la date ; ne lève jamais (le cron relance) */
async function sendOne(address: EmailAddress, audience: EmailAudience): Promise<void> {
  const number = formatAddressNumber(address.addressNumber);
  const { order } = address.serviceRequest;
  try {
    const email = buildServiceAddressEmail(address, audience);
    const text = email.sections.map((lines) => lines.join('\n')).join('\n\n');
    const recipients =
      audience === 'internal'
        ? { to: INTERNAL_EMAIL, replyTo: order.email } // répondre écrit directement au client
        : { to: order.email, replyTo: CUSTOMER_REPLY_TO }; // si le client répond, ça arrive à l'interne
    await sendEmail({
      ...recipients,
      subject: email.subject,
      // Le pied de page du gabarit HTML contient déjà les coordonnées
      text: audience === 'client' ? `${text}\n\nPancarte Express\n${CONTACT.mainPhone} · ${CONTACT.infoEmail}` : text,
      html: await renderTextEmail({ title: email.title, sections: email.htmlSections, locale: email.locale }),
    });
  } catch (err) {
    console.error(`[service-email] Échec du courriel ${audience} (relancé par le cron) :`, number, err);
    return;
  }
  try {
    await prisma.serviceAddress.update({
      where: { id: address.id },
      data: audience === 'internal' ? { internalEmailSentAt: new Date() } : { clientEmailSentAt: new Date() },
    });
  } catch (err) {
    console.error(`[service-email] Envoi ${audience} non enregistré (doublon possible au prochain cron) :`, number, err);
  }
}

/**
 * Envoie, pour chaque numéro PE de la commande, le courriel interne et celui du client qui ne sont pas encore partis.
 * Ne lève jamais : un échec laisse la date vide, le cron le relance.
 */
export async function sendServiceAddressEmails(orderId: string): Promise<void> {
  let addresses: EmailAddress[];
  try {
    addresses = await prisma.serviceAddress.findMany({
      where: {
        serviceRequest: { orderId, order: CONFIRMED_ORDER_WHERE },
        OR: [{ internalEmailSentAt: null }, { clientEmailSentAt: null }],
      },
      orderBy: { addressNumber: 'asc' },
      select: addressSelect,
    });
  } catch (err) {
    console.error('[service-email] Lecture des adresses impossible :', orderId, err);
    return;
  }

  // Une adresse à la fois : ménage le SMTP
  for (const address of addresses) {
    if (!address.internalEmailSentAt) await sendOne(address, 'internal');
    if (!address.clientEmailSentAt) await sendOne(address, 'client');
  }
}