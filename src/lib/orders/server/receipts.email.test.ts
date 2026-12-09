import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({ order: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() } }));
const sendEmail = vi.hoisted(() => vi.fn());
const sendServiceAddressEmails = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/email/sendEmail', () => ({
  sendEmail,
  INTERNAL_EMAIL: 'equipe@pancarte.test',
  CUSTOMER_REPLY_TO: 'info@pancarte.test',
}));
// Courriels par numéro PE : testés dans serviceAddress.email.test.ts
vi.mock('./serviceAddress.email', () => ({ sendServiceAddressEmails }));

const { sendReceipts, retryUnsentReceipts } = await import('./receipts.email');

const order = {
  orderNumber: 1042,
  locale: 'fr' as 'fr' | 'en',
  userId: null as string | null,
  placedAsGuest: true,
  internalReceiptSentAt: null as Date | null,
  clientReceiptSentAt: null as Date | null,
  firstName: 'Ana',
  lastName: 'Roy',
  email: 'ana@example.com',
  phone: null,
  billedToEmail: null as string | null,
  companyName: null as string | null,
  billingAddress: null as string | null,
  additionalInfo: null as string | null,
  paidAt: null as Date | null,
  deliveryMode: 'PICKUP',
  deliveryStreet: null,
  deliveryCity: null,
  deliveryPostalCode: null,
  subtotal: 2999,
  tps: 150,
  tvq: 299,
  total: 3448,
  products: [{ productSlug: 'boites-a-cles', productName: 'Boîte à clés', quantity: 1, unitPrice: 2999 }],
  serviceRequests: [],
};

describe('sendReceipts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    prismaMock.order.findUnique.mockResolvedValue(order);
    sendEmail.mockResolvedValue(undefined);
    prismaMock.order.update.mockResolvedValue({});
  });

  it("envoie le reçu interne puis la confirmation au client, via sendEmail", async () => {
    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail).toHaveBeenNthCalledWith(1, expect.objectContaining({ to: 'equipe@pancarte.test', replyTo: 'ana@example.com' }));
    expect(sendEmail).toHaveBeenNthCalledWith(2, expect.objectContaining({ to: 'ana@example.com', replyTo: 'info@pancarte.test' }));
  });

  it("ne choisit jamais l'expéditeur (imposé par sendEmail)", async () => {
    await sendReceipts('o1');

    for (const [options] of sendEmail.mock.calls) expect(options).not.toHaveProperty('from');
  });

  it('envoie la confirmation client même si le courriel interne échoue', async () => {
    sendEmail.mockRejectedValueOnce(new Error('SMTP indisponible'));

    await expect(sendReceipts('o1')).resolves.toBeUndefined();
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ to: 'ana@example.com' }));
  });

  it('enregistre chaque envoi réussi', async () => {
    await sendReceipts('o1');

    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1' }, data: { internalReceiptSentAt: expect.any(Date) } }),
    );
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1' }, data: { clientReceiptSentAt: expect.any(Date) } }),
    );
  });

  it("n'enregistre pas un envoi échoué (il sera relancé)", async () => {
    sendEmail.mockRejectedValueOnce(new Error('SMTP indisponible'));

    await sendReceipts('o1');

    expect(prismaMock.order.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: { clientReceiptSentAt: expect.any(Date) } }));
  });

  it('ne renvoie que les courriels sans date d\'envoi', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...order, internalReceiptSentAt: new Date() });

    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'ana@example.com' }));
  });

  it('le cron relance chaque commande en attente', async () => {
    prismaMock.order.findMany.mockResolvedValue([{ id: 'o1' }, { id: 'o2' }]);

    await expect(retryUnsentReceipts()).resolves.toBe(2);
    expect(prismaMock.order.findUnique).toHaveBeenCalledTimes(2);
  });

  it('v1 : annonce la facture des produits et la soumission des services', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order,
      serviceRequests: [{ requestType: 'residential', addresses: [] }],
    });

    await sendReceipts('o1');

    const [internal, client] = sendEmail.mock.calls.map(([options]) => options as { text: string });
    expect(internal.text).toContain('Paiement : à facturer (aucun paiement en ligne)');
    expect(internal.text).toContain('Total estimé (produits seulement)');
    expect(internal.text).toContain('Produits : envoyer la facture officielle');
    expect(internal.text).toContain('Services : à facturer sur soumission');
    expect(client.text).toContain('Total estimé (produits seulement)');
    expect(client.text).toContain('Notre équipe vous enverra la facture officielle');
    expect(client.text).toContain('Le prix des services vous sera communiqué par soumission');
  });

  it('envoie la confirmation dans la langue du checkout, le reçu interne restant en français', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order,
      locale: 'en',
      serviceRequests: [
        {
          requestType: 'residential',
          addresses: [
            {
              addressNumber: 11111,
              // Délai par adresse
              delay: 'urgent12h',
              requestedDate: null,
              kind: 'civicAddress',
              streetNumber: '200',
              streetName: 'Boulevard Lebeau',
              apartment: null,
              description: null,
              nearbyAddress: null,
              city: 'Montréal',
              services: [{ type: 'removal', details: {} }],
              attachments: [],
            },
          ],
        },
      ],
    });

    await sendReceipts('o1');

    const [internal, client] = sendEmail.mock.calls.map(([options]) => options as { subject: string; text: string });
    expect(internal.text).toContain('Produits :');
    expect(internal.text).toContain('Retrait');
    // Le reçu de la commande ne liste que le numéro et les types ; le détail part dans le courriel du numéro
    expect(internal.text).toContain('- PE-11111 — Retrait');
    expect(internal.text).not.toContain('Boulevard Lebeau');
    expect(client.subject).toBe('Your order #1042 confirmation | Pancarte Express');
    expect(client.text).toContain('Key box ×1');
    expect(client.text).toContain('GST: ');
    expect(client.text).toContain('Turnaround: Urgent 12 h');
    expect(client.text).toContain('- PE-11111 [Residential request] 200 Boulevard Lebeau, Montréal: Removal');
    expect(client.text).toContain('Our team will send you the official invoice');
    expect(client.text).toContain('Estimated total (products only)');
  });

  it("n'ajoute pas de mention sur les services s'il n'y en a pas", async () => {
    await sendReceipts('o1');

    const { text } = sendEmail.mock.calls[1][0] as { text: string };
    expect(text).not.toContain('soumission');
    expect(text).toContain('Total estimé : ');
    expect(text).toContain('Notre équipe vous enverra la facture officielle');
  });

  it('courriel interne : indique si le client est membre ou invité', async () => {
    await sendReceipts('o1');
    const guest = (sendEmail.mock.calls[0][0] as { text: string }).text;
    expect(guest).toContain('Ce client est un invité');

    sendEmail.mockClear();
    prismaMock.order.findUnique.mockResolvedValue({ ...order, userId: 'u1', placedAsGuest: false });
    await sendReceipts('o1');
    expect((sendEmail.mock.calls[0][0] as { text: string }).text).toContain('Ce client possède un compte membre');
  });

  it('membre dont le compte a été supprimé : reste « membre » (placedAsGuest figé à la commande)', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...order, userId: null, placedAsGuest: false });
    await sendReceipts('o1');
    expect((sendEmail.mock.calls[0][0] as { text: string }).text).toContain('Ce client possède un compte membre');
  });

  it('invité : facturation dans le courriel interne et la confirmation', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order, companyName: 'Immo Roy', billingAddress: '123 rue Principale, Montréal', additionalInfo: 'Appeler avant',
    });
    await sendReceipts('o1');
    const internal = (sendEmail.mock.calls[0][0] as { text: string }).text;
    expect(internal).toContain('Entreprise : Immo Roy');
    expect(internal).toContain('Adresse de facturation : 123 rue Principale, Montréal');
    expect(internal).toContain('Informations supplémentaires : Appeler avant');
    expect((sendEmail.mock.calls[1][0] as { text: string }).text).toContain('123 rue Principale, Montréal');
  });

  it('membre facturé à son admin : facturation du payeur et « Facturé à »', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order, userId: 'u1', billedToEmail: 'admin@agence.test', companyName: 'Agence Roy', billingAddress: '500 boul. Lebeau, Montréal',
    });
    await sendReceipts('o1');
    const internal = (sendEmail.mock.calls[0][0] as { text: string }).text;
    expect(internal).toContain('Facturé à : admin@agence.test');
    expect(internal).toContain('Entreprise : Agence Roy');
    expect(internal).toContain('Adresse de facturation : 500 boul. Lebeau, Montréal');
  });

  it('membre qui paie lui-même : pas de ligne « Facturé à »', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...order, userId: 'u1', billedToEmail: order.email });
    await sendReceipts('o1');
    expect((sendEmail.mock.calls[0][0] as { text: string }).text).not.toContain('Facturé à');
  });

  it('envoie aussi la confirmation à un client connecté', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...order, userId: 'u1' });

    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ to: 'ana@example.com' }));
  });

  it('envoie les courriels détaillés par numéro PE après le reçu interne', async () => {
    await sendReceipts('o1');

    expect(sendServiceAddressEmails).toHaveBeenCalledWith('o1');
  });

  it("n'envoie rien si la commande est introuvable", async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);

    await expect(sendReceipts('o1')).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("services seuls, sans information supplémentaire : pas de reçu interne, mais marqué comme traité", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order, products: [], serviceRequests: [{ requestType: 'residential', addresses: [] }],
    });

    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'ana@example.com' }));
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { internalReceiptSentAt: expect.any(Date) } }),
    );
    expect(sendServiceAddressEmails).toHaveBeenCalledWith('o1');
  });

  it('services seuls avec une information supplémentaire : reçu interne envoyé', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order, products: [], additionalInfo: 'Appeler avant', serviceRequests: [{ requestType: 'residential', addresses: [] }],
    });

    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenNthCalledWith(1, expect.objectContaining({ to: 'equipe@pancarte.test' }));
    expect((sendEmail.mock.calls[0][0] as { text: string }).text).toContain('Informations supplémentaires : Appeler avant');
  });

  it("une information faite d'espaces seulement ne compte pas", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...order, products: [], additionalInfo: '   ', serviceRequests: [{ requestType: 'residential', addresses: [] }],
    });

    await sendReceipts('o1');

    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
});
