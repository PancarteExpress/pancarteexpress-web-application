import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { installationDetails, removalDetails } from './serviceAddress.email.fixtures';

const prismaMock = vi.hoisted(() => ({ serviceAddress: { findMany: vi.fn(), update: vi.fn() } }));
const sendEmail = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/email/sendEmail', () => ({
  sendEmail,
  INTERNAL_EMAIL: 'equipe@pancarte.test',
  CUSTOMER_REPLY_TO: 'info@pancarte.test',
}));

const { buildServiceAddressEmail, sendServiceAddressEmails } = await import('./serviceAddress.email');
const { describeServiceDetailsText } = await import('@/features/services/utils/serviceDetailsText');
const { servicesTranslator } = await import('@/lib/i18n/looseTranslator');

/** Comme en base : détails stockés en JSON */
const asJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.JsonValue;

const address = (
  addressNumber: number,
  { locale = 'fr', placedAsGuest = false }: { locale?: 'fr' | 'en'; placedAsGuest?: boolean } = {},
) => ({
  id: `a${addressNumber}`,
  addressNumber,
  kind: 'civicAddress' as const,
  streetNumber: '200',
  streetName: 'Boulevard Lebeau',
  apartment: null,
  postalCode: 'H4N 1R4',
  description: null,
  nearbyAddress: null,
  city: 'Montréal',
  delay: 'urgent12h' as const,
  requestedDate: null,
  additionalInfo: null as string | null,
  internalEmailSentAt: null as Date | null,
  clientEmailSentAt: null as Date | null,
  attachments: [] as { id: string; fileName: string }[],
  services: [
    { type: 'installation' as const, details: asJson(installationDetails) },
    { type: 'removal' as const, details: asJson(removalDetails) },
  ],
  serviceRequest: {
    requestType: 'residential' as const,
    order: {
      orderNumber: 1042, firstName: 'Ana', lastName: 'Roy', email: 'ana@example.com', phone: null, locale, placedAsGuest,
      billedToEmail: null as string | null, companyName: null as string | null, billingAddress: null as string | null,
      billedTo: null as { firstName: string; lastName: string; phoneNumber: string | null } | null,
    },
  },
});

const textOf = (sections: string[][]) => sections.map((lines) => lines.join('\n')).join('\n\n');

describe('courriel interne par numéro PE', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockResolvedValue(undefined);
    prismaMock.serviceAddress.update.mockResolvedValue({});
  });

  it('détaille chaque service de l’adresse', () => {
    const { subject, title, sections } = buildServiceAddressEmail(address(11111));
    const text = textOf(sections);

    expect(subject).toBe('Ana Roy - [PE-11111] Installation, Retrait — 200 Boulevard Lebeau, Montréal');
    expect(title).toBe('Ana Roy - PE-11111 — Installation, Retrait');
    expect(text).toContain('Commande n° 1042');
    expect(text).toContain('Adresse : 200 Boulevard Lebeau, Montréal H4N 1R4');
    expect(text).toContain('Délai : Urgence 12 h');
    expect(text).toContain('Courriel : ana@example.com');
    expect(text).toContain('INSTALLATION');
    expect(text).toContain('    Nom affiché : Ana Roy');
    expect(text).toContain('  Code : 1234');
    expect(text).toContain('RETRAIT');
    expect(text).toContain('  Pancarte 1 : Au sol');
  });

  it('indique si le client est membre ou invité', () => {
    const t = servicesTranslator('fr');
    expect(buildServiceAddressEmail(address(11111)).sections[0][0]).toBe(t('emails.memberClient'));
    expect(buildServiceAddressEmail(address(11111, { placedAsGuest: true })).sections[0][0]).toBe(t('emails.guestClient'));
  });

  it('reste en français même si la commande est en anglais', () => {
    const text = textOf(buildServiceAddressEmail(address(11111, { locale: 'en' })).sections);
    expect(text).toContain('Délai : Urgence 12 h');
  });

  it('HTML : service et sections soulignés, éléments et libellés en gras ; texte brut sans repères', () => {
    const { sections, htmlSections } = buildServiceAddressEmail(address(11111));
    const html = htmlSections.flat();

    expect(html).toContainEqual({ kind: 'heading', level: 1, text: 'INSTALLATION' });
    expect(html).toContainEqual(expect.objectContaining({ kind: 'heading', level: 2, text: 'Pancartes (2)', indent: 0 }));
    expect(html).toContainEqual({ kind: 'heading', level: 3, text: 'Pancarte 1', indent: 1 });
    expect(html).toContainEqual({ kind: 'pair', label: 'Nom affiché : ', value: 'Ana Roy', indent: 2 });
    // Texte brut : aucun caractère invisible
    expect(sections.flat().join('\n')).not.toMatch(/[]/);
  });

  it('pièces jointes : titre souligné, puce + nom en gras, lien cliquable, ligne vide entre les fichiers', () => {
    const a = { ...address(11111), attachments: [{ id: 'f1', fileName: 'DSC01752.JPG' }, { id: 'f2', fileName: 'plan.pdf' }] };
    const { sections, htmlSections } = buildServiceAddressEmail(a);

    const html = htmlSections[htmlSections.length - 2];
    expect(html[0]).toEqual({ kind: 'heading', level: 1, text: 'PIÈCES JOINTES :' });
    expect(html[1]).toBe('');
    expect(html[2]).toEqual({ kind: 'bullet', text: 'DSC01752.JPG :' });
    expect(html[3]).toEqual({ kind: 'link', href: expect.stringContaining('/api/attachments/f1') });
    expect(html[4]).toBe('');
    expect(html[5]).toEqual({ kind: 'bullet', text: 'plan.pdf :' });
    expect(html).toHaveLength(7); // pas de ligne vide à la fin, pas de mention des 30 jours à l'interne

    const text = sections[sections.length - 2];
    expect(text.slice(0, 3)).toEqual(['PIÈCES JOINTES :', '', '• DSC01752.JPG :']);
  });

  it('informations supplémentaires : section après les services, une ligne par ligne saisie', () => {
    const { sections } = buildServiceAddressEmail({ ...address(11111), additionalInfo: 'Clé chez le voisin\n\nSonner deux fois' });
    expect(sections).toContainEqual(['INFORMATIONS SUPPLÉMENTAIRES', 'Clé chez le voisin', 'Sonner deux fois']);
  });

  it('signale des détails illisibles au lieu de les masquer', () => {
    const a = { ...address(11111), services: [{ type: 'correction' as const, details: asJson({ kind: 'inconnu' }) }] };
    const text = buildServiceAddressEmail(a).sections.flat().join('\n');

    expect(text).toContain('Détails illisibles');
  });

  it('facturation : le client qui paie lui-même', () => {
    const a = address(11111);
    a.serviceRequest.order = { ...a.serviceRequest.order, companyName: 'Agence Roy', billingAddress: '500 boul. Lebeau, Montréal' };

    expect(buildServiceAddressEmail(a).sections.at(-1)).toEqual([
      'FACTURATION',
      'Entreprise : Agence Roy',
      'Nom : Ana Roy',
      'Adresse : 500 boul. Lebeau, Montréal',
      'Courriel : ana@example.com',
    ]);
  });

  it("facturation : membre facturé à son admin → coordonnées de l'admin", () => {
    const a = address(11111);
    a.serviceRequest.order = {
      ...a.serviceRequest.order,
      billedToEmail: 'admin@agence.test',
      billedTo: { firstName: 'Marc', lastName: 'Admin', phoneNumber: '(514) 555-0000' },
      billingAddress: '500 boul. Lebeau, Montréal',
    };
    const { sections, htmlSections } = buildServiceAddressEmail(a);

    expect(sections.at(-1)).toEqual([
      'FACTURATION',
      "Facturé à l'administrateur de l'équipe",
      'Nom : Marc Admin',
      'Adresse : 500 boul. Lebeau, Montréal',
      'Téléphone : (514) 555-0000',
      'Courriel : admin@agence.test',
    ]);
    expect(htmlSections.at(-1)?.[0]).toEqual({ kind: 'heading', level: 1, text: 'FACTURATION' });
  });

  it("facturation : compte de l'admin supprimé → courriel figé seulement", () => {
    const a = address(11111);
    a.serviceRequest.order = { ...a.serviceRequest.order, billedToEmail: 'admin@agence.test', billedTo: null };

    expect(buildServiceAddressEmail(a).sections.at(-1)).toEqual([
      'FACTURATION',
      "Facturé à l'administrateur de l'équipe",
      'Courriel : admin@agence.test',
    ]);
  });
});

describe('courriel client par numéro PE', () => {
  it('mêmes détails, sans le bloc de coordonnées du client', () => {
    const { subject, title, sections } = buildServiceAddressEmail(address(11111), 'client');
    const text = textOf(sections);

    expect(subject).toBe('[PE-11111] Installation, Retrait — 200 Boulevard Lebeau, Montréal');
    expect(title).toBe('PE-11111 — Installation, Retrait');
    expect(text).toContain('Commande n° 1042');
    expect(text).toContain('Adresse : 200 Boulevard Lebeau, Montréal H4N 1R4');
    expect(text).toContain('    Nom affiché : Ana Roy');
    expect(text).not.toContain('Courriel :');
    expect(text).not.toContain('Téléphone :');
    // Pas de mention membre / invité côté client
    expect(text).not.toContain(servicesTranslator('fr')('emails.memberClient'));
  });

  it('pièces jointes avec la mention des 30 jours', () => {
    const a = { ...address(11111), attachments: [{ id: 'f1', fileName: 'plan.pdf' }] };
    const { sections, htmlSections } = buildServiceAddressEmail(a, 'client');

    expect(sections[sections.length - 1]).toContain('Liens valides 30 jours.');
    expect(htmlSections[htmlSections.length - 1]).toContainEqual({ kind: 'link', href: expect.stringContaining('/api/attachments/f1') });
  });

  it('dans la langue de la commande', () => {
    const { sections, locale } = buildServiceAddressEmail(address(11111, { locale: 'en' }), 'client');
    const text = textOf(sections);

    expect(locale).toBe('en');
    expect(text).toContain('Order #1042');
    expect(text).toContain('Address: 200 Boulevard Lebeau, Montréal H4N 1R4');
    expect(text).toContain('Timeframe: Urgent 12 h');
    expect(text).toContain('    Displayed name: Ana Roy');
  });

  it("pas de bloc facturation dans la version client", () => {
    const a = address(11111);
    a.serviceRequest.order = { ...a.serviceRequest.order, companyName: 'Agence Roy', billingAddress: '1 rue A' };
    expect(buildServiceAddressEmail(a, 'client').sections.flat()).not.toContain('FACTURATION');
  });
});

describe('envoi des courriels par numéro PE', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockResolvedValue(undefined);
    prismaMock.serviceAddress.update.mockResolvedValue({});
  });

  it('envoie le courriel interne et celui du client pour chaque numéro, puis les marque', async () => {
    prismaMock.serviceAddress.findMany.mockResolvedValue([address(11111), address(11112)]);

    await sendServiceAddressEmails('o1');

    expect(sendEmail).toHaveBeenCalledTimes(4);
    expect(sendEmail).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ to: 'equipe@pancarte.test', replyTo: 'ana@example.com', subject: expect.stringContaining('[PE-11111]') }),
    );
    expect(sendEmail).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ to: 'ana@example.com', replyTo: 'info@pancarte.test', subject: expect.stringContaining('[PE-11111]') }),
    );
    expect(prismaMock.serviceAddress.update).toHaveBeenCalledWith({
      where: { id: 'a11112' },
      data: { internalEmailSentAt: expect.any(Date) },
    });
    expect(prismaMock.serviceAddress.update).toHaveBeenCalledWith({
      where: { id: 'a11112' },
      data: { clientEmailSentAt: expect.any(Date) },
    });
  });

  it('ne renvoie pas un courriel déjà parti', async () => {
    prismaMock.serviceAddress.findMany.mockResolvedValue([{ ...address(11111), internalEmailSentAt: new Date() }]);

    await sendServiceAddressEmails('o1');

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'ana@example.com' }));
  });

  it("ne marque pas un courriel dont l'envoi a échoué (relancé par le cron)", async () => {
    prismaMock.serviceAddress.findMany.mockResolvedValue([address(11111), address(11112)]);
    sendEmail.mockRejectedValueOnce(new Error('SMTP indisponible')); // interne de PE-11111

    await sendServiceAddressEmails('o1');

    expect(sendEmail).toHaveBeenCalledTimes(4);
    expect(prismaMock.serviceAddress.update).toHaveBeenCalledTimes(3);
    expect(prismaMock.serviceAddress.update).not.toHaveBeenCalledWith({
      where: { id: 'a11111' },
      data: { internalEmailSentAt: expect.any(Date) },
    });
  });
});

describe('texte détaillé des services', () => {
  it('installation : ajouts sous leur pancarte, ceux sur place à part', () => {
    const lines = describeServiceDetailsText('installation', installationDetails, servicesTranslator('fr'), 'fr') ?? [];

    // Pancarte 1 : ajout « Vendu » ; pancarte 2 : visite libre du samedi
    expect(lines).toContain('    Ajouts : Vendu — Régulier');
    expect(lines).toContain('    Ajouts : Visite libre samedi 13 h 30 à 16 h 00');
    // L'unité restante de « Vendu » va sur une pancarte déjà sur place
    const onSite = lines.indexOf('Ajouts — pancartes sur place');
    expect(lines.slice(onSite, onSite + 3)).toEqual(['Ajouts — pancartes sur place', '  Vendu — Régulier', '    Sur place']);
    expect(lines).toContain('Détails de la visite libre');
    expect(lines.some((l) => l.includes('Affichettes'))).toBe(false);
  });

  it('existe aussi en anglais', () => {
    const lines = describeServiceDetailsText('installation', installationDetails, servicesTranslator('en'), 'en');

    expect(lines).toContain('    Displayed name: Ana Roy');
    expect(lines).toContain('  Removal the following Monday: Yes (Monday, November 23, 2026)');
  });
});