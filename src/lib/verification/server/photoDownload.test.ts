import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { downloadPhotos, MAX_PHOTOS } from './photoDownload';

const fetchMock = vi.fn();

function image(type = 'image/jpeg', bytes = 3) {
  return new Response(new Uint8Array(bytes).fill(1), { status: 200, headers: { 'content-type': type } });
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('downloadPhotos', () => {
  it('encode les images en base64', async () => {
    fetchMock.mockResolvedValue(image());
    const result = await downloadPhotos(['https://x.test/1.jpg']);
    expect(result).toEqual({ ok: true, photos: [{ mimeType: 'image/jpeg', base64: 'AQEB' }], skipped: 0 });
  });

  it('ignore les réponses en erreur, les autres types et les échecs réseau', async () => {
    fetchMock
      .mockResolvedValueOnce(image())
      .mockResolvedValueOnce(new Response('', { status: 403 }))
      .mockResolvedValueOnce(image('text/html'))
      .mockRejectedValueOnce(new Error('fetch failed'));
    const result = await downloadPhotos(['a', 'b', 'c', 'd']);
    expect(result).toMatchObject({ ok: true, skipped: 3 });
  });

  it(`au plus ${MAX_PHOTOS} photos`, async () => {
    fetchMock.mockImplementation(async () => image());
    const result = await downloadPhotos(Array.from({ length: MAX_PHOTOS + 2 }, (_, i) => `u${i}`));
    expect(fetchMock).toHaveBeenCalledTimes(MAX_PHOTOS);
    expect(result).toMatchObject({ ok: true, skipped: 2 });
  });

  it('erreur si aucune photo n’est lisible', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));
    expect(await downloadPhotos(['a'])).toEqual({ ok: false, error: 'Aucune photo n’a pu être téléchargée' });
  });
});