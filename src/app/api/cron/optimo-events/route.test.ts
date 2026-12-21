import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { syncCompletedTasks } = vi.hoisted(() => ({ syncCompletedTasks: vi.fn() }));
vi.mock('@/lib/verification/server/syncCompletedTasks', () => ({ syncCompletedTasks }));

import { GET } from './route';

function request(authorization = 'Bearer secret-test') {
  return new Request('https://exemple.test/api/cron/optimo-events', { headers: { authorization } });
}

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secret-test');
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  syncCompletedTasks.mockReset();
});

describe('GET /api/cron/optimo-events', () => {
  it.each([
    ['mauvais secret', 'Bearer autre'],
    ['sans en-tête', ''],
  ])('401 : %s', async (_, authorization) => {
    const res = await GET(request(authorization));
    expect(res.status).toBe(401);
    expect(syncCompletedTasks).not.toHaveBeenCalled();
  });

  it('401 si CRON_SECRET est absent, même avec un en-tête « vide »', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await GET(request('Bearer '))).status).toBe(401);
  });

  it('200 avec le résumé de la synchronisation', async () => {
    const summary = { ok: true, saved: 2, skipped: 0, rounds: 1, remainingEvents: 0 };
    syncCompletedTasks.mockResolvedValue(summary);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(summary);
  });

  it('502 si la synchronisation échoue', async () => {
    syncCompletedTasks.mockResolvedValue({ ok: false, error: 'get_events : fetch failed', saved: 0 });
    const res = await GET(request());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'optimoFailed', detail: 'get_events : fetch failed', saved: 0 });
  });
});