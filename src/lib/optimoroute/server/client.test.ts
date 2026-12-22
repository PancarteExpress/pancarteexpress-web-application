import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
 
vi.mock('server-only', () => ({}));
 
import { getOptimoCompletionDetails, getOptimoEvents, MAX_COMPLETION_ORDERS, getOptimoOrders } from './client';
 
const fetchMock = vi.fn();
 
function respond(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}
 
function calledUrl(): URL {
  return new URL(fetchMock.mock.calls[0][0] as string);
}
 
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('OPTIMOROUTE_API_KEY', 'cle-test');
});
 
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
 
describe('getOptimoEvents', () => {
  it('envoie la clé et le tag, et renvoie les événements avec le nouveau tag', async () => {
    respond({
      success: true,
      events: [
        { event: 'on_duty', unixTimestamp: 1, driverName: 'Alex' },
        {
          event: 'success',
          unixTimestamp: 2,
          utcTime: '2026-12-16T15:00:00',
          orderNo: 'TEST-PE-11320',
          orderId: 'abc',
          position: { latitude: 45.5, longitude: -73.6, timestamp: 2, distanceToLocation: 12 },
          champInconnu: 'conservé',
        },
      ],
      tag: 'tag-2',
      remainingEvents: 0,
    });
 
    const result = await getOptimoEvents('tag-1');
 
    const url = calledUrl();
    expect(url.pathname).toBe('/v1/get_events');
    expect(url.searchParams.get('key')).toBe('cle-test');
    expect(url.searchParams.get('after_tag')).toBe('tag-1');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET' });
 
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tag).toBe('tag-2');
    expect(result.events).toHaveLength(2);
    expect(result.events[1]).toMatchObject({ event: 'success', orderNo: 'TEST-PE-11320', champInconnu: 'conservé' });
  });
 
  it('premier appel : after_tag vide', async () => {
    respond({ success: true, events: [], tag: 't' });
    await getOptimoEvents();
    expect(calledUrl().searchParams.get('after_tag')).toBe('');
  });
 
  it('garde le tag précédent si la réponse n’en contient pas', async () => {
    respond({ success: true, events: [] });
    const result = await getOptimoEvents('tag-1');
    expect(result).toMatchObject({ ok: true, tag: 'tag-1', remainingEvents: 0 });
  });
 
  it('renvoie le code d’erreur de l’API', async () => {
    respond({ success: false, code: 'ERR_TOO_MANY_CONNECTIONS', message: 'Trop de connexions' });
    expect(await getOptimoEvents()).toEqual({ ok: false, error: 'ERR_TOO_MANY_CONNECTIONS : Trop de connexions' });
  });
 
  it('réponse illisible', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    expect(await getOptimoEvents()).toEqual({ ok: false, error: 'HTTP 502 : réponse illisible' });
  });
 
  it('erreur réseau sans exposer la clé', async () => {
    fetchMock.mockRejectedValueOnce(new Error('fetch failed'));
    const result = await getOptimoEvents();
    expect(result).toEqual({ ok: false, error: 'fetch failed' });
  });
 
  it('clé manquante : aucun appel', async () => {
    vi.stubEnv('OPTIMOROUTE_API_KEY', '');
    expect(await getOptimoEvents()).toEqual({ ok: false, error: 'OPTIMOROUTE_API_KEY manquante' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
 
describe('getOptimoCompletionDetails', () => {
  it('envoie les références (id ou numéro) en POST et renvoie les photos', async () => {
    respond({
      success: true,
      orders: [
        {
          orderNo: 'TEST-PE-11320',
          success: true,
          data: {
            status: 'success',
            startTime: { unixTimestamp: 1, utcTime: '2026-12-16T14:50:00', localTime: '2026-12-16T09:50:00' },
            endTime: { unixTimestamp: 2, utcTime: '2026-12-16T15:00:00', localTime: '2026-12-16T10:00:00' },
            form: {
              note: 'Installée',
              images: [{ type: 'image/jpeg', url: 'https://exemple.test/photo1.jpg?token=x' }],
            },
            tracking_url: 'https://exemple.test/suivi',
          },
        },
        { orderNo: 'TEST-PE-99999', success: false, code: 'ERR_ORD_NOT_FOUND', message: 'Order not found' },
      ],
    });
 
    const result = await getOptimoCompletionDetails([{ orderNo: 'TEST-PE-11320' }, { orderNo: 'TEST-PE-99999' }]);
 
    const url = calledUrl();
    expect(url.pathname).toBe('/v1/get_completion_details');
    expect(url.searchParams.get('key')).toBe('cle-test');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      orders: [{ orderNo: 'TEST-PE-11320' }, { orderNo: 'TEST-PE-99999' }],
    });
 
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.orders[0].data?.form?.images?.[0].url).toBe('https://exemple.test/photo1.jpg?token=x');
    expect(result.orders[1]).toMatchObject({ success: false, code: 'ERR_ORD_NOT_FOUND' });
  });
 
  it('liste vide : aucun appel', async () => {
    expect(await getOptimoCompletionDetails([])).toEqual({ ok: true, orders: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
 
  it(`refuse plus de ${MAX_COMPLETION_ORDERS} numéros`, async () => {
    const refs = Array.from({ length: MAX_COMPLETION_ORDERS + 1 }, (_, i) => ({ orderNo: `PE-${i}` }));
    const result = await getOptimoCompletionDetails(refs);
    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
 
  it('accepte form et champs à null', async () => {
    respond({ success: true, orders: [{ orderNo: 'PE-1', success: true, data: { status: 'servicing', form: null, endTime: null } }] });
    const result = await getOptimoCompletionDetails([{ orderNo: 'PE-1' }]);
    expect(result).toMatchObject({ ok: true, orders: [{ data: { status: 'servicing', form: null } }] });
  });
 
  // Réponse réelle observée le 16 déc. 2026 : une seule tâche en erreur met success = false à la racine
  it('success = false à la racine mais liste présente : pas une erreur globale', async () => {
    respond({
      success: false,
      orders: [
        { orderNo: 'PE-11271', success: false, code: 'ERR_MULTIPLE_ORD_FOUND', message: 'Multiple orders with the matching orderNo were found.' },
        { id: 'abc123', success: true, data: { status: 'success' } },
      ],
    });
    const result = await getOptimoCompletionDetails([{ orderNo: 'PE-11271' }, { id: 'abc123' }]);
    expect(result).toMatchObject({
      ok: true,
      orders: [{ code: 'ERR_MULTIPLE_ORD_FOUND' }, { id: 'abc123', data: { status: 'success' } }],
    });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      orders: [{ orderNo: 'PE-11271' }, { id: 'abc123' }],
    });
  });
 
  it('success = false sans liste : erreur globale', async () => {
    respond({ success: false, code: 'AUTH_KEY_UNKNOWN', message: 'Clé inconnue' });
    expect(await getOptimoCompletionDetails([{ id: 'x' }])).toEqual({ ok: false, error: 'AUTH_KEY_UNKNOWN : Clé inconnue' });
  });
});

describe('getOptimoOrders', () => {
  it('demande les tâches par id en POST et renvoie leurs notes', async () => {
    respond({
      success: false, // une tâche en erreur met success = false à la racine
      orders: [
        { id: 'a', success: true, data: { id: 'a', orderNo: '51794 NOTE', notes: 'Installer pancarte' } },
        { id: 'b', success: false, code: 'ERR_ORD_NOT_FOUND' },
      ],
    });

    const result = await getOptimoOrders([{ id: 'a' }, { id: 'b' }]);

    const url = calledUrl();
    expect(url.pathname).toBe('/v1/get_orders');
    expect(url.searchParams.get('key')).toBe('cle-test');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ orders: [{ id: 'a' }, { id: 'b' }] });
    expect(result).toMatchObject({
      ok: true,
      orders: [{ id: 'a', data: { notes: 'Installer pancarte' } }, { id: 'b', code: 'ERR_ORD_NOT_FOUND' }],
    });
  });

  it('liste vide : aucun appel', async () => {
    expect(await getOptimoOrders([])).toEqual({ ok: true, orders: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it(`refuse plus de ${MAX_COMPLETION_ORDERS} références`, async () => {
    const refs = Array.from({ length: MAX_COMPLETION_ORDERS + 1 }, (_, i) => ({ id: `id-${i}` }));
    expect((await getOptimoOrders(refs)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('erreur globale : sans liste', async () => {
    respond({ success: false, code: 'AUTH_KEY_UNKNOWN', message: 'Clé inconnue' });
    expect(await getOptimoOrders([{ id: 'a' }])).toEqual({ ok: false, error: 'AUTH_KEY_UNKNOWN : Clé inconnue' });
  });
});