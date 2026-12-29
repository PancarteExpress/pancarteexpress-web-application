import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({ serviceVerification: { findMany: vi.fn() } }));
const analyzeVerification = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('./analyzeVerification', () => ({ analyzeVerification, STALE_LOCK_MS: 5 * 60_000 }));

const { analyzePendingVerifications, MAX_ANALYSES_PER_RUN, MAX_AUTO_ATTEMPTS } = await import('./analyzePending');

const NOW = new Date('2026-12-28T15:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AI_AUTO_ANALYSIS_ENABLED', 'true');
  prismaMock.serviceVerification.findMany.mockResolvedValue([{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }]);
});

afterEach(() => vi.unstubAllEnvs());

describe('analyzePendingVerifications', () => {
  it.each([undefined, '', 'false', '1', 'TRUE'])('interrupteur coupé (« %s ») : rien n’est lu ni analysé', async (value) => {
    // undefined : variable absente, même si elle est définie dans le terminal qui lance les tests
    vi.stubEnv('AI_AUTO_ANALYSIS_ENABLED', value);

    expect(await analyzePendingVerifications(NOW)).toEqual({ enabled: false, analyzed: 0, failed: 0, withoutAi: 0 });
    expect(prismaMock.serviceVerification.findMany).not.toHaveBeenCalled();
    expect(analyzeVerification).not.toHaveBeenCalled();
  });

  it('cherche les nouvelles, les erreurs à réessayer et les analyses abandonnées, les plus récentes d’abord', async () => {
    prismaMock.serviceVerification.findMany.mockResolvedValue([]);
    await analyzePendingVerifications(NOW);

    expect(prismaMock.serviceVerification.findMany).toHaveBeenCalledWith({
      where: {
        reviewedAt: null,
        OR: [
          { status: 'PENDING' },
          { status: 'ERROR', nextAttemptAt: { lte: NOW }, attempts: { lt: MAX_AUTO_ATTEMPTS } },
          { status: 'PROCESSING', lockedAt: { lt: new Date(NOW.getTime() - 5 * 60_000) } },
        ],
      },
      select: { id: true },
      orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: MAX_ANALYSES_PER_RUN,
    });
  });

  it('analyse chaque tâche une à une et compte les résultats', async () => {
    analyzeVerification
      .mockResolvedValueOnce({ ok: true, verdict: 'PASS', usedAi: true })
      .mockResolvedValueOnce({ ok: true, verdict: 'UNCERTAIN', usedAi: false }) // ex. tâche saisie dans OptimoRoute
      .mockResolvedValueOnce({ ok: false, error: 'Gemini : 429 quota' });

    const result = await analyzePendingVerifications(NOW);

    expect(analyzeVerification.mock.calls.map((c) => c[0])).toEqual(['v1', 'v2', 'v3']);
    expect(result).toEqual({ enabled: true, analyzed: 1, failed: 1, withoutAi: 1 });
  });

  it('budget de temps dépassé : plus de nouvelle analyse, la suite au prochain passage', async () => {
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValueOnce(0); // début
    nowSpy.mockReturnValueOnce(1_000); // avant v1
    nowSpy.mockReturnValueOnce(130_000); // avant v2 : budget dépassé
    analyzeVerification.mockResolvedValue({ ok: true, verdict: 'PASS', usedAi: true });

    const result = await analyzePendingVerifications(NOW);

    expect(analyzeVerification).toHaveBeenCalledTimes(1);
    expect(result.analyzed).toBe(1);
    nowSpy.mockRestore();
  });
});