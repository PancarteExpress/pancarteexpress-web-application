import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  user: { findMany: vi.fn(), updateMany: vi.fn() },
}));
const emails = vi.hoisted(() => ({
  sendInactivityWarningEmail: vi.fn(),
  sendInactiveAccountsSummary: vi.fn(),
}));
const deletion = vi.hoisted(() => ({
  deleteUserAccount: vi.fn(),
  notifyDeletedAccount: vi.fn(),
}));
// ActionError simplifiée : le vrai module importe la session (Auth.js), inutile ici
const ActionError = vi.hoisted(() => class ActionError extends Error {});

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auth/actionGuard', () => ({ ActionError }));
vi.mock('@/lib/users/server/inactivity.emails', () => emails);
vi.mock('@/lib/users/server/deleteUserAccount', () => deletion);

const { processInactiveAccounts } = await import('./inactiveAccounts');

const NOW = new Date('2027-12-10T08:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const inactiveUser = (id: string, email: string) => ({
  id,
  email,
  firstName: 'Ana',
  locale: 'fr',
  lastActiveAt: new Date(NOW.getTime() - 340 * DAY),
});

/** Premier findMany = comptes à avertir, second = comptes à supprimer */
function setAccounts(toWarn: unknown[], toDelete: unknown[] = []) {
  prismaMock.user.findMany.mockResolvedValueOnce(toWarn).mockResolvedValueOnce(toDelete);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
  emails.sendInactivityWarningEmail.mockResolvedValue(undefined);
  emails.sendInactiveAccountsSummary.mockResolvedValue(undefined);
});

describe('processInactiveAccounts — avertissements', () => {
  it('avertit le compte et le marque comme averti', async () => {
    setAccounts([inactiveUser('u1', 'ana@example.com')]);

    const result = await processInactiveAccounts(NOW);

    expect(emails.sendInactivityWarningEmail).toHaveBeenCalledOnce();
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', inactivityWarningSentAt: null },
      data: { inactivityWarningSentAt: NOW },
    });
    expect(result).toEqual({ inactiveWarned: 1, inactiveDeleted: 0, inactiveSkipped: 0 });
  });

  it('annonce une suppression au moins 30 jours après l\'avertissement', async () => {
    // Inactif depuis 400 jours : la date « dernière activité + 365 » est déjà passée
    setAccounts([{ ...inactiveUser('u1', 'ana@example.com'), lastActiveAt: new Date(NOW.getTime() - 400 * DAY) }]);

    await processInactiveAccounts(NOW);

    const { deletionDate } = emails.sendInactivityWarningEmail.mock.calls[0][0];
    expect(deletionDate.getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it.each([
    ['code SMTP 5xx', { responseCode: 550 }],
    ['adresse mal formée (EENVELOPE)', { code: 'EENVELOPE' }],
  ])('refus définitif (%s) : compte marqué averti, signalé dans le résumé', async (_, error) => {
    setAccounts([inactiveUser('u1', 'pas-un-courriel')]);
    emails.sendInactivityWarningEmail.mockRejectedValueOnce(Object.assign(new Error('refusé'), error));

    const result = await processInactiveAccounts(NOW);

    expect(prismaMock.user.updateMany).toHaveBeenCalledOnce();
    expect(result.inactiveWarned).toBe(1);
    const summary = emails.sendInactiveAccountsSummary.mock.calls[0][0];
    expect(summary.warned).toEqual(['pas-un-courriel (adresse invalide, non prévenu)']);
  });

  it.each([
    ['panne réseau', {}],
    ['refus temporaire (4xx)', { responseCode: 421 }],
  ])('échec temporaire (%s) : compte non marqué, réessayé demain', async (_, error) => {
    setAccounts([inactiveUser('u1', 'ana@example.com')]);
    emails.sendInactivityWarningEmail.mockRejectedValueOnce(Object.assign(new Error('indisponible'), error));

    const result = await processInactiveAccounts(NOW);

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
    expect(result.inactiveWarned).toBe(0);
  });

  it('une adresse invalide ne bloque pas les comptes suivants', async () => {
    setAccounts([inactiveUser('u1', 'invalide'), inactiveUser('u2', 'bob@example.com')]);
    emails.sendInactivityWarningEmail.mockRejectedValueOnce(Object.assign(new Error('refusé'), { responseCode: 553 }));

    const result = await processInactiveAccounts(NOW);

    expect(emails.sendInactivityWarningEmail).toHaveBeenCalledTimes(2);
    expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(2);
    expect(result.inactiveWarned).toBe(2);
  });
});

describe('processInactiveAccounts — suppressions', () => {
  it('supprime le compte et envoie le courriel d\'au revoir', async () => {
    setAccounts([], [{ id: 'u9', email: 'old@example.com' }]);
    const deleted = { id: 'u9', email: 'old@example.com', firstName: null, locale: 'fr', promotedAdmin: null };
    deletion.deleteUserAccount.mockResolvedValueOnce(deleted);

    const result = await processInactiveAccounts(NOW);

    expect(deletion.deleteUserAccount).toHaveBeenCalledWith('u9', {
      inactiveBefore: new Date(NOW.getTime() - 365 * DAY),
    });
    expect(deletion.notifyDeletedAccount).toHaveBeenCalledWith(deleted);
    expect(result.inactiveDeleted).toBe(1);
  });

  it('compte impossible à supprimer : ignoré, avec la raison dans le résumé', async () => {
    setAccounts([], [{ id: 'u9', email: 'admin@example.com' }]);
    deletion.deleteUserAccount.mockRejectedValueOnce(new ActionError('Compte redevenu actif.'));

    const result = await processInactiveAccounts(NOW);

    expect(result.inactiveSkipped).toBe(1);
    const summary = emails.sendInactiveAccountsSummary.mock.calls[0][0];
    expect(summary.skipped).toEqual([{ email: 'admin@example.com', reason: 'Compte redevenu actif.' }]);
  });
});

describe('processInactiveAccounts — résumé', () => {
  it("n'envoie pas de résumé s'il ne s'est rien passé", async () => {
    setAccounts([], []);

    await processInactiveAccounts(NOW);

    expect(emails.sendInactiveAccountsSummary).not.toHaveBeenCalled();
  });
});