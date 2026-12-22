import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  syncCursor: { findUnique: vi.fn(), upsert: vi.fn() },
  serviceAddress: { findMany: vi.fn() },
  serviceVerification: { upsert: vi.fn() },
  $transaction: vi.fn(),
}));
const fetchCompletedTasks = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/optimoroute/server/completedTasks', () => ({ fetchCompletedTasks }));

const { syncCompletedTasks, parseOptimoUtc, OPTIMO_EVENTS_CURSOR } = await import('./syncCompletedTasks');

function task(overrides: Record<string, unknown> = {}) {
  return {
    optimoId: 'id-1',
    orderNo: 'PE-11320',
    addressNumber: 11320,
    isOpenHouseRemoval: false,
    status: 'success',
    completedAt: '2026-12-16T16:18:54',
    orderNotes: 'Installer pancarte',
    note: 'Fait',
    distanceMeters: 8.5,
    photos: [{ url: 'https://exemple.test/p.jpg?sig=x', type: 'image/jpeg' }],
    error: null,
    ...overrides,
  };
}

function batch(tasks: unknown[], tag: string | null, remainingEvents = 0) {
  return { ok: true, tag, remainingEvents, tasks, raw: { events: [], completions: [] } };
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.syncCursor.findUnique.mockResolvedValue({ key: OPTIMO_EVENTS_CURSOR, value: 'tag-1' });
  prismaMock.serviceAddress.findMany.mockResolvedValue([{ id: 'addr-1', addressNumber: 11320 }]);
  // Les opérations sont des descriptions ; la transaction les « exécute »
  prismaMock.serviceVerification.upsert.mockImplementation((args) => ({ op: 'verification', args }));
  prismaMock.syncCursor.upsert.mockImplementation((args) => ({ op: 'cursor', args }));
  prismaMock.$transaction.mockImplementation(async (ops: unknown[]) => ops);
});

describe('syncCompletedTasks', () => {
  it('reprend au curseur, enregistre les tâches et avance le curseur dans la même transaction', async () => {
    fetchCompletedTasks.mockResolvedValue(batch([task()], 'tag-2'));

    const result = await syncCompletedTasks();

    expect(fetchCompletedTasks).toHaveBeenCalledWith('tag-1');
    expect(result).toEqual({ ok: true, saved: 1, skipped: 0, rounds: 1, remainingEvents: 0 });

    const ops = prismaMock.$transaction.mock.calls[0][0];
    expect(ops.map((o: { op: string }) => o.op)).toEqual(['verification', 'cursor']);

    const data = {
      orderNo: 'PE-11320',
      addressNumber: 11320,
      serviceAddressId: 'addr-1',
      isOpenHouseRemoval: false,
      optimoStatus: 'success',
      completedAt: new Date('2026-12-16T16:18:54Z'),
      orderNotes: 'Installer pancarte',
      note: 'Fait',
      distanceMeters: 8.5,
      photoCount: 1,
      fetchError: null,
    };
    expect(prismaMock.serviceVerification.upsert).toHaveBeenCalledWith({
      where: { optimoId: 'id-1' },
      create: { optimoId: 'id-1', ...data },
      update: data,
    });
    expect(prismaMock.syncCursor.upsert).toHaveBeenCalledWith({
      where: { key: OPTIMO_EVENTS_CURSOR },
      create: { key: OPTIMO_EVENTS_CURSOR, value: 'tag-2' },
      update: { value: 'tag-2' },
    });
  });

  it('premier passage : sans curseur', async () => {
    prismaMock.syncCursor.findUnique.mockResolvedValue(null);
    fetchCompletedTasks.mockResolvedValue(batch([], 'tag-1'));
    await syncCompletedTasks();
    expect(fetchCompletedTasks).toHaveBeenCalledWith(undefined);
  });

  it('numéro PE absent de la base : enregistré sans lien', async () => {
    prismaMock.serviceAddress.findMany.mockResolvedValue([]);
    fetchCompletedTasks.mockResolvedValue(batch([task()], 'tag-2'));
    await syncCompletedTasks();
    expect(prismaMock.serviceVerification.upsert.mock.calls[0][0].create.serviceAddressId).toBeNull();
  });

  it('tâche saisie dans OptimoRoute (sans numéro PE) : enregistrée sans lien, sans recherche d’adresse', async () => {
    fetchCompletedTasks.mockResolvedValue(
      batch([task({ optimoId: 'id-9', orderNo: '51794 NOTE', addressNumber: null })], 'tag-2'),
    );
    const result = await syncCompletedTasks();
    expect(result).toMatchObject({ ok: true, saved: 1 });
    expect(prismaMock.serviceAddress.findMany).not.toHaveBeenCalled();
    expect(prismaMock.serviceVerification.upsert.mock.calls[0][0].create).toMatchObject({
      optimoId: 'id-9',
      orderNo: '51794 NOTE',
      addressNumber: null,
      serviceAddressId: null,
    });
  });

  it('ne touche jamais aux champs de l’analyse IA', async () => {
    fetchCompletedTasks.mockResolvedValue(batch([task()], 'tag-2'));
    await syncCompletedTasks();
    const { update } = prismaMock.serviceVerification.upsert.mock.calls[0][0];
    for (const field of ['status', 'verdict', 'reviewVerdict', 'attempts', 'nextAttemptAt']) {
      expect(update).not.toHaveProperty(field);
    }
  });

  it('ignore les tâches sans id OptimoRoute', async () => {
    fetchCompletedTasks.mockResolvedValue(batch([task(), task({ optimoId: null, orderNo: 'PE-2' })], 'tag-2'));
    const result = await syncCompletedTasks();
    expect(result).toMatchObject({ ok: true, saved: 1, skipped: 1 });
    expect(prismaMock.serviceVerification.upsert).toHaveBeenCalledTimes(1);
  });

  it('aucune tâche : avance quand même le curseur, sans chercher d’adresse', async () => {
    fetchCompletedTasks.mockResolvedValue(batch([], 'tag-2'));
    await syncCompletedTasks();
    expect(prismaMock.serviceAddress.findMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction.mock.calls[0][0]).toHaveLength(1);
  });

  it('pas de nouveau tag : le curseur n’est pas écrit', async () => {
    fetchCompletedTasks.mockResolvedValue(batch([task()], null));
    await syncCompletedTasks();
    expect(prismaMock.syncCursor.upsert).not.toHaveBeenCalled();
  });

  it('événements restants : enchaîne les lots, au plus 3', async () => {
    fetchCompletedTasks
      .mockResolvedValueOnce(batch([task()], 'tag-2', 800))
      .mockResolvedValueOnce(batch([task({ optimoId: 'id-2' })], 'tag-3', 300))
      .mockResolvedValueOnce(batch([], 'tag-4', 10));

    const result = await syncCompletedTasks();

    expect(fetchCompletedTasks.mock.calls.map((c) => c[0])).toEqual(['tag-1', 'tag-2', 'tag-3']);
    expect(result).toEqual({ ok: true, saved: 2, skipped: 0, rounds: 3, remainingEvents: 10 });
  });

  it('échec OptimoRoute : rien n’est écrit, le curseur n’avance pas', async () => {
    fetchCompletedTasks.mockResolvedValue({ ok: false, error: 'get_events : fetch failed' });
    const result = await syncCompletedTasks();
    expect(result).toEqual({ ok: false, error: 'get_events : fetch failed', saved: 0 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('échec au 2e lot : le 1er reste enregistré', async () => {
    fetchCompletedTasks
      .mockResolvedValueOnce(batch([task()], 'tag-2', 800))
      .mockResolvedValueOnce({ ok: false, error: 'get_completion_details : fetch failed' });
    const result = await syncCompletedTasks();
    expect(result).toEqual({ ok: false, error: 'get_completion_details : fetch failed', saved: 1 });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('parseOptimoUtc', () => {
  it.each([
    ['2026-12-16T16:18:54', '2026-12-16T16:18:54.000Z'],
    ['2026-12-16T16:18:54Z', '2026-12-16T16:18:54.000Z'],
  ])('%s', (input, expected) => {
    expect(parseOptimoUtc(input)?.toISOString()).toBe(expected);
  });

  it.each([null, '', 'pas une date'])('« %s » → null', (input) => {
    expect(parseOptimoUtc(input)).toBeNull();
  });
});