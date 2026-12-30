import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  serviceVerification: { findUnique: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

const { markVerificationReviewed, listVerificationsForAdmin } = await import('./verification.service');

const NOW = new Date('2026-12-29T20:40:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.serviceVerification.updateMany.mockResolvedValue({ count: 1 });
});

describe('markVerificationReviewed', () => {
  it('verdict de l’IA : le recopie dans reviewVerdict, avec la date', async () => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue({ status: 'DONE', verdict: 'PASS', reviewedAt: null });

    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('ok');
    expect(prismaMock.serviceVerification.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', status: 'DONE', verdict: 'PASS', reviewedAt: null },
      data: { reviewVerdict: 'PASS', reviewedAt: NOW },
    });
  });

  it('panne de l’IA : confirmée aussi, sans verdict', async () => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue({ status: 'ERROR', verdict: 'FAIL', reviewedAt: null });

    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('ok');
    expect(prismaMock.serviceVerification.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', status: 'ERROR', verdict: 'FAIL', reviewedAt: null },
      data: { reviewVerdict: null, reviewedAt: NOW },
    });
  });

  it.each(['PENDING', 'PROCESSING'])('IA sans réponse (%s) : refusé', async (status) => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue({ status, verdict: null, reviewedAt: null });
    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('notAnalyzed');
    expect(prismaMock.serviceVerification.updateMany).not.toHaveBeenCalled();
  });

  it('déjà confirmée : refusé', async () => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue({ status: 'DONE', verdict: 'PASS', reviewedAt: NOW });
    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('alreadyReviewed');
    expect(prismaMock.serviceVerification.updateMany).not.toHaveBeenCalled();
  });

  it('tâche introuvable', async () => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue(null);
    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('notFound');
  });

  it('analyse changée entre la lecture et l’écriture : rien n’est confirmé', async () => {
    prismaMock.serviceVerification.findUnique.mockResolvedValue({ status: 'DONE', verdict: 'PASS', reviewedAt: null });
    prismaMock.serviceVerification.updateMany.mockResolvedValue({ count: 0 });
    await expect(markVerificationReviewed('v1', NOW)).resolves.toBe('changed');
  });
});

describe('listVerificationsForAdmin', () => {
  it('à confirmer : du plus urgent au moins urgent, les plus anciennes d’abord dans chaque groupe', async () => {
    prismaMock.serviceVerification.findMany.mockResolvedValue([]);
    await listVerificationsForAdmin('toConfirm');

    const calls = prismaMock.serviceVerification.findMany.mock.calls.map((c) => c[0]);
    expect(calls.map((c) => c.where)).toEqual([
      { reviewedAt: null, status: 'DONE', verdict: 'FAIL' },
      { reviewedAt: null, status: 'DONE', verdict: 'UNCERTAIN' },
      { reviewedAt: null, status: 'ERROR' },
      { reviewedAt: null, status: 'DONE', verdict: 'PASS' },
      { reviewedAt: null, status: { in: ['PENDING', 'PROCESSING'] } },
    ]);
    for (const call of calls) {
      expect(call.orderBy).toEqual([{ completedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }]);
    }
  });

  it('à confirmer : s’arrête à 100 tâches, les plus urgentes gardées', async () => {
    const fails = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}` }));
    const uncertains = Array.from({ length: 40 }, (_, i) => ({ id: `u${i}` }));
    prismaMock.serviceVerification.findMany.mockResolvedValueOnce(fails).mockResolvedValueOnce(uncertains);

    const rows = await listVerificationsForAdmin('toConfirm');

    expect(rows.map((r) => r.id)).toEqual([...fails, ...uncertains].map((r) => r.id));
    const takes = prismaMock.serviceVerification.findMany.mock.calls.map((c) => c[0].take);
    expect(takes).toEqual([100, 40]); // groupes suivants non lus : la liste est pleine
  });

  it('à confirmer avec recherche : le filtre s’applique à chaque groupe', async () => {
    prismaMock.serviceVerification.findMany.mockResolvedValue([]);
    await listVerificationsForAdmin('toConfirm', '11713');
    for (const [call] of prismaMock.serviceVerification.findMany.mock.calls) {
      expect(call.where).toMatchObject({ reviewedAt: null, orderNo: { contains: '11713', mode: 'insensitive' } });
    }
  });

  it('confirmées : seulement celles qui ont une confirmation, les dernières confirmées d’abord', async () => {
    await listVerificationsForAdmin('confirmed');
    expect(prismaMock.serviceVerification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { reviewedAt: { not: null } },
        orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    );
  });

  it('recherche : partie du numéro, sans tenir compte de la casse', async () => {
    await listVerificationsForAdmin('confirmed', 'pe-117');
    expect(prismaMock.serviceVerification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { reviewedAt: { not: null }, orderNo: { contains: 'pe-117', mode: 'insensitive' } },
      }),
    );
  });
});