import 'server-only';

/** Limites par analyse : au-delà, Gemini n'apprend rien de plus et la requête grossit */
export const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

export type DownloadedPhoto = { mimeType: string; base64: string };

/**
 * Télécharge les photos (liens CloudFront signés d'OptimoRoute) pour les envoyer à Gemini.
 * Rien n'est stocké. Une photo illisible, trop lourde ou d'un autre type est ignorée ;
 * une erreur seulement si AUCUNE photo n'a pu être lue.
 */
export async function downloadPhotos(
  urls: string[],
): Promise<{ ok: true; photos: DownloadedPhoto[]; skipped: number } | { ok: false; error: string }> {
  const results = await Promise.all(urls.slice(0, MAX_PHOTOS).map(downloadOne));
  const photos = results.filter((p): p is DownloadedPhoto => p !== null);
  if (photos.length === 0) return { ok: false, error: 'Aucune photo n’a pu être téléchargée' };
  return { ok: true, photos, skipped: urls.length - photos.length };
}

async function downloadOne(url: string): Promise<DownloadedPhoto | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    if (!res.ok) return null;
    const mimeType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.has(mimeType)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
    return { mimeType, base64: bytes.toString('base64') };
  } catch {
    return null;
  }
}