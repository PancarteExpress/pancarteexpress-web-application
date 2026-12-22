import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { getOptimoEvents, getOptimoCompletionDetails, getOptimoOrders } = vi.hoisted(() => ({
  getOptimoEvents: vi.fn(),
  getOptimoCompletionDetails: vi.fn(),
  getOptimoOrders: vi.fn(),
}));
vi.mock('./client', () => ({ getOptimoEvents, getOptimoCompletionDetails, getOptimoOrders }));

import { fetchCompletedTasks } from './completedTasks';

const photo = (n: number) => ({ type: 'image/jpeg', url: `https://exemple.test/p${n}.jpg?token=x` });

function completion(ref: { orderNo: string } | { id: string }, images = [photo(1)]) {
  return {
    ...ref,
    success: true,
    data: {
      status: 'success',
      endTime: { unixTimestamp: 2, utcTime: '2026-12-16T15:00:00', localTime: '2026-12-16T10:00:00' },
      startPosition: { latitude: 45.5, longitude: -73.4, distanceToLocation: 9.3 },
      endPosition: { latitude: 45.5, longitude: -73.4, accuracy: 4, distanceToLocation: 8.5 },
      form: { note: 'Fait', images },
    },
  };
}

beforeEach(() => {
  vi.stubEnv('VERCEL_ENV', 'preview');
  getOptimoOrders.mockResolvedValue({ ok: true, orders: [] }); // sans notes par défaut
});

afterEach(() => {
  vi.unstubAllEnvs();
  getOptimoEvents.mockReset();
  getOptimoCompletionDetails.mockReset();
  getOptimoOrders.mockReset();
});

describe('fetchCompletedTasks', () => {
  it('garde seulement les « success » de cet environnement, sans doublon', async () => {
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 'tag-2',
      remainingEvents: 0,
      events: [
        { event: 'on_duty', unixTimestamp: 1 },
        { event: 'start_service', orderNo: 'TEST-PE-11320', unixTimestamp: 2 },
        { event: 'success', orderNo: 'TEST-PE-11320', orderId: 'id-1', unixTimestamp: 3, utcTime: '2026-12-16T14:59:00' },
        { event: 'success', orderNo: 'TEST-PE-11320', orderId: 'id-1', unixTimestamp: 4 }, // même tâche, deux fois
        { event: 'success', orderNo: 'TEST-PE-11320-R', orderId: 'id-2', unixTimestamp: 5 },
        { event: 'failed', orderNo: 'TEST-PE-11400', unixTimestamp: 6 },
        { event: 'success', orderNo: 'PE-11500', unixTimestamp: 7 }, // vraie tâche : ignorée hors prod
        { event: 'success', orderNo: '58812', unixTimestamp: 8 }, // ancien site
        { event: 'success', unixTimestamp: 9 }, // sans numéro
      ],
    });
    getOptimoCompletionDetails.mockResolvedValue({
      ok: true,
      orders: [completion({ id: 'id-1' }, [photo(1), photo(2)]), completion({ id: 'id-2' }, [])],
    });

    const result = await fetchCompletedTasks('tag-1');

    expect(getOptimoEvents).toHaveBeenCalledWith('tag-1');
    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ id: 'id-1' }, { id: 'id-2' }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tag).toBe('tag-2');
    expect(result.tasks).toEqual([
      {
        optimoId: 'id-1',
        orderNo: 'TEST-PE-11320',
        addressNumber: 11320,
        isOpenHouseRemoval: false,
        status: 'success',
        completedAt: '2026-12-16T15:00:00',
        orderNotes: null,
        note: 'Fait',
        distanceMeters: 8.5,
        photos: [
          { url: 'https://exemple.test/p1.jpg?token=x', type: 'image/jpeg' },
          { url: 'https://exemple.test/p2.jpg?token=x', type: 'image/jpeg' },
        ],
        error: null,
      },
      expect.objectContaining({ orderNo: 'TEST-PE-11320-R', isOpenHouseRemoval: true, photos: [] }),
    ]);
    expect(result.raw.events).toHaveLength(9);
  });

  it('en production, ignore les tâches TEST', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't',
      remainingEvents: 0,
      events: [
        { event: 'success', orderNo: 'TEST-PE-1' },
        { event: 'success', orderNo: 'PE-11500' },
      ],
    });
    getOptimoCompletionDetails.mockResolvedValue({ ok: true, orders: [completion({ orderNo: 'PE-11500' })] });

    await fetchCompletedTasks();
    // Sans orderId dans l'événement : repli sur le numéro
    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ orderNo: 'PE-11500' }]);
  });

  it('erreur propre à une tâche : les autres sont gardées', async () => {
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't',
      remainingEvents: 0,
      events: [
        { event: 'success', orderNo: 'TEST-PE-1', utcTime: '2026-12-16T15:00:00' },
        { event: 'success', orderNo: 'TEST-PE-2' },
        { event: 'success', orderNo: 'TEST-PE-3' },
      ],
    });
    getOptimoCompletionDetails.mockResolvedValue({
      ok: true,
      orders: [
        { orderNo: 'TEST-PE-1', success: false, code: 'ERR_ORD_NOT_FOUND', message: 'Order not found' },
        completion({ orderNo: 'TEST-PE-2' }),
        // TEST-PE-3 absente de la réponse
      ],
    });

    const result = await fetchCompletedTasks();
    if (!result.ok) throw new Error(result.error);
    expect(result.tasks[0]).toMatchObject({
      orderNo: 'TEST-PE-1',
      status: null,
      completedAt: '2026-12-16T15:00:00', // repli sur l'heure de l'événement
      distanceMeters: null,
      photos: [],
      error: 'ERR_ORD_NOT_FOUND : Order not found',
    });
    expect(result.tasks[1]).toMatchObject({ orderNo: 'TEST-PE-2', error: null });
    expect(result.tasks[2]).toMatchObject({ orderNo: 'TEST-PE-3', error: 'Absente de la réponse de get_completion_details' });
  });

  // Cas réel du 16 déc. 2026 : deux tâches OptimoRoute portaient le numéro PE-11271
  it('numéro en double : deux tâches distinctes, interrogées par id', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't',
      remainingEvents: 0,
      events: [
        { event: 'success', orderNo: 'PE-11271', orderId: 'a', unixTimestamp: 1 },
        { event: 'success', orderNo: 'PE-11271', orderId: 'b', unixTimestamp: 2 },
      ],
    });
    getOptimoCompletionDetails.mockResolvedValue({
      ok: true,
      orders: [completion({ id: 'a' }, [photo(1)]), completion({ id: 'b' }, [photo(2), photo(3)])],
    });

    const result = await fetchCompletedTasks();
    if (!result.ok) throw new Error(result.error);
    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ id: 'a' }, { id: 'b' }]);
    expect(result.tasks.map((t) => [t.optimoId, t.orderNo, t.photos.length])).toEqual([
      ['a', 'PE-11271', 1],
      ['b', 'PE-11271', 2],
    ]);
  });

  it('production : accepte aussi les tâches saisies à la main dans OptimoRoute', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't',
      remainingEvents: 0,
      events: [
        { event: 'success', orderNo: 'PE-11500', orderId: 'a', unixTimestamp: 1 },
        { event: 'success', orderNo: '51794 NOTE', orderId: 'b', unixTimestamp: 2 },
        { event: 'success', orderNo: '', orderId: 'c', unixTimestamp: 3 }, // numéro vide
        { event: 'success', orderNo: 'TEST-PE-1', orderId: 'd', unixTimestamp: 4 }, // tâche de test : ignorée
        { event: 'start_service', orderNo: '60417', orderId: 'e', unixTimestamp: 5 }, // pas encore terminée
        { event: 'success', unixTimestamp: 6 }, // ni id ni numéro : ignorée
      ],
    });
    getOptimoCompletionDetails.mockResolvedValue({
      ok: true,
      orders: [completion({ id: 'a' }), completion({ id: 'b' }), completion({ id: 'c' }, [])],
    });

    const result = await fetchCompletedTasks();
    if (!result.ok) throw new Error(result.error);

    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    expect(result.tasks.map((t) => [t.optimoId, t.orderNo, t.addressNumber, t.isOpenHouseRemoval, t.error])).toEqual([
      ['a', 'PE-11500', 11500, false, null],
      ['b', '51794 NOTE', null, false, null],
      ['c', null, null, false, null],
    ]);
  });

  it('notes de la tâche (get_orders) : lues par id, distinctes de la note du chauffeur', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  getOptimoEvents.mockResolvedValue({
    ok: true,
    tag: 't',
    remainingEvents: 0,
    events: [
      { event: 'success', orderNo: '51794 NOTE', orderId: 'a', unixTimestamp: 1 },
      { event: 'success', orderNo: 'PE-11500', orderId: 'b', unixTimestamp: 2 },
      { event: 'success', orderNo: 'PE-11501', orderId: 'c', unixTimestamp: 3 },
    ],
  });
  getOptimoCompletionDetails.mockResolvedValue({
    ok: true,
    orders: [completion({ id: 'a' }), completion({ id: 'b' }), completion({ id: 'c' })],
  });
  getOptimoOrders.mockResolvedValue({
    ok: true,
    orders: [
      { id: 'a', success: true, data: { notes: '  Installer pancarte RE/MAX\nCôté gauche  ' } },
      { id: 'b', success: true, data: { notes: '   ' } }, // vide
      { id: 'c', success: false, code: 'ERR_ORD_NOT_FOUND' },
    ],
  });

  const result = await fetchCompletedTasks();
  if (!result.ok) throw new Error(result.error);

  expect(getOptimoOrders).toHaveBeenCalledWith([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  expect(result.tasks.map((t) => [t.optimoId, t.orderNotes, t.note])).toEqual([
      ['a', 'Installer pancarte RE/MAX\nCôté gauche', 'Fait'],
      ['b', null, 'Fait'],
      ['c', null, 'Fait'],
    ]);
  });

  it('échec de get_orders : erreur (le tag ne doit pas avancer)', async () => {
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't2',
      remainingEvents: 0,
      events: [{ event: 'success', orderNo: 'TEST-PE-1', orderId: 'a' }],
    });
    getOptimoCompletionDetails.mockResolvedValue({ ok: true, orders: [completion({ id: 'a' })] });
    getOptimoOrders.mockResolvedValue({ ok: false, error: 'fetch failed' });

    expect(await fetchCompletedTasks('t1')).toEqual({ ok: false, error: 'get_orders : fetch failed' });
  });

  it('aucune tâche terminée : pas d’appel aux détails inutile, tag avancé', async () => {
    getOptimoEvents.mockResolvedValue({ ok: true, tag: 't2', remainingEvents: 0, events: [{ event: 'on_duty' }] });
    getOptimoCompletionDetails.mockResolvedValue({ ok: true, orders: [] });

    const result = await fetchCompletedTasks('t1');
    expect(result).toMatchObject({ ok: true, tag: 't2', tasks: [] });
    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([]); // le client renvoie [] sans appel réseau
  });

  it('échec de get_events : erreur, rien d’autre', async () => {
    getOptimoEvents.mockResolvedValue({ ok: false, error: 'ERR_TOO_MANY_CONNECTIONS : Trop de connexions' });
    expect(await fetchCompletedTasks('t1')).toEqual({
      ok: false,
      error: 'get_events : ERR_TOO_MANY_CONNECTIONS : Trop de connexions',
    });
    expect(getOptimoCompletionDetails).not.toHaveBeenCalled();
  });

  it('échec des détails : erreur (le tag ne doit pas avancer)', async () => {
    getOptimoEvents.mockResolvedValue({
      ok: true,
      tag: 't2',
      remainingEvents: 0,
      events: [{ event: 'success', orderNo: 'TEST-PE-1' }],
    });
    getOptimoCompletionDetails.mockResolvedValue({ ok: false, error: 'fetch failed' });

    expect(await fetchCompletedTasks('t1')).toEqual({ ok: false, error: 'get_completion_details : fetch failed' });
  });
});