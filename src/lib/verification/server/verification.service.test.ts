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
  it('à confirmer : pas encore confirmées, les plus anciennes d’abord', async () => {
    await listVerificationsForAdmin('toConfirm');
    expect(prismaMock.serviceVerification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { reviewedAt: null },
        orderBy: [{ completedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
        take: 100,
      }),
    );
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