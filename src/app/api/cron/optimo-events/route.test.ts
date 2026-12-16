import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { fetchCompletedTasks } = vi.hoisted(() => ({ fetchCompletedTasks: vi.fn() }));
vi.mock('@/lib/optimoroute/server/completedTasks', () => ({ fetchCompletedTasks }));

import { GET } from './route';

const URL_BASE = 'https://exemple.test/api/cron/optimo-events';

function request(query = '', authorization = 'Bearer secret-test') {
  return new Request(`${URL_BASE}${query}`, { headers: { authorization } });
}

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secret-test');
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchCompletedTasks.mockReset();
});

describe('GET /api/cron/optimo-events', () => {
  it.each([
    ['mauvais secret', 'Bearer autre'],
    ['sans en-tête', ''],
  ])('401 : %s', async (_, authorization) => {
    const res = await GET(request('', authorization));
    expect(res.status).toBe(401);
    expect(fetchCompletedTasks).not.toHaveBeenCalled();
  });

  it('401 si CRON_SECRET est absent, même avec un en-tête « vide »', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const res = await GET(request('', 'Bearer '));
    expect(res.status).toBe(401);
  });

  it('transmet after_tag et renvoie un résumé sans URL de photo', async () => {
    fetchCompletedTasks.mockResolvedValue({
      ok: true,
      tag: 'tag-2',
      remainingEvents: 0,
      tasks: [
        {
          optimoId: 'id-1',
          orderNo: 'TEST-PE-11320',
          addressNumber: 11320,
          isOpenHouseRemoval: false,
          status: 'success',
          completedAt: '2026-12-16T15:00:00',
          note: 'Fait',
          distanceMeters: 8.5,
          photos: [{ url: 'https://exemple.test/p1.jpg?token=secret', type: 'image/jpeg' }],
          error: null,
        },
      ],
      raw: { events: [], completions: [] },
    });

    const res = await GET(request('?after_tag=tag-1'));

    expect(fetchCompletedTasks).toHaveBeenCalledWith('tag-1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      tag: 'tag-2',
      remainingEvents: 0,
      tasks: [
        { orderNo: 'TEST-PE-11320', status: 'success', completedAt: '2026-12-16T15:00:00', photoCount: 1, error: null },
      ],
    });
    expect(JSON.stringify(body)).not.toContain('token=');
  });

  it('sans after_tag : premier appel', async () => {
    fetchCompletedTasks.mockResolvedValue({ ok: true, tag: 't', remainingEvents: 0, tasks: [], raw: { events: [], completions: [] } });
    await GET(request());
    expect(fetchCompletedTasks).toHaveBeenCalledWith(undefined);
  });

  it('502 si OptimoRoute échoue', async () => {
    fetchCompletedTasks.mockResolvedValue({ ok: false, error: 'get_events : fetch failed' });
    const res = await GET(request());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'optimoFailed', detail: 'get_events : fetch failed' });
  });
});