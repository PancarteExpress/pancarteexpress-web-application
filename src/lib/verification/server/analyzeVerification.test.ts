import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  serviceVerification: { updateMany: vi.fn(), count: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
}));
const getOptimoCompletionDetails = vi.hoisted(() => vi.fn());
const downloadPhotos = vi.hoisted(() => vi.fn());
const askGemini = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/optimoroute/server/client', () => ({ getOptimoCompletionDetails }));
vi.mock('./photoDownload', () => ({ downloadPhotos }));
vi.mock('./geminiClient', () => ({ askGemini }));
vi.mock('./expectedService', () => ({ describeExpectedService: () => 'Installation demandée' }));

const { analyzeVerification } = await import('./analyzeVerification');

const row = {
  id: 'v1',
  optimoId: 'opt-1',
  addressNumber: 11320,
  isOpenHouseRemoval: false,
  orderNotes: null,
  serviceAddress: { addressNumber: 11320, services: [] },
};
const verdict = {
  verdict: 'PASS',
  confidence: 0.9,
  summary: 'Conforme.',
  findings: [{ criterion: 'Pancarte', expected: 'Sur poteau', observed: 'Sur poteau', ok: true }],
};

function completion(images: { url: string }[]) {
  return { ok: true, orders: [{ id: 'opt-1', success: true, data: { status: 'success', form: { images } } }] };
}

function lastUpdate() {
  return prismaMock.serviceVerification.update.mock.calls.at(-1)?.[0].data;
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.serviceVerification.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue(row);
  getOptimoCompletionDetails.mockResolvedValue(completion([{ url: 'https://x.test/1.jpg' }]));
  downloadPhotos.mockResolvedValue({ ok: true, photos: [{ mimeType: 'image/jpeg', base64: 'AQEB' }], skipped: 0 });
  askGemini.mockResolvedValue({ ok: true, text: JSON.stringify(verdict), model: 'gemini-4-hydrogen', inputTokens: 1000, outputTokens: 200 });
});

describe('analyzeVerification', () => {
  it('chemin complet : réserve, lit les photos fraîches, appelle Gemini et enregistre le verdict', async () => {
    const result = await analyzeVerification('v1');

    expect(prismaMock.serviceVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PROCESSING' }) }),
    );
    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ id: 'opt-1' }]);
    expect(downloadPhotos).toHaveBeenCalledWith(['https://x.test/1.jpg']);
    expect(askGemini.mock.calls[0][0].prompt).toContain('Installation demandée');
    expect(result).toEqual({ ok: true, verdict: 'PASS', usedAi: true });
    expect(lastUpdate()).toMatchObject({
      status: 'DONE',
      verdict: 'PASS',
      confidence: 0.9,
      summary: 'Conforme.',
      findings: verdict.findings,
      model: 'gemini-4-hydrogen',
      promptVersion: 'v1',
      inputTokens: 1000,
      outputTokens: 200,
      lastError: null,
      lockedAt: null,
    });
  });

  it('déjà en cours : rien n’est fait', async () => {
    prismaMock.serviceVerification.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.serviceVerification.count.mockResolvedValue(1);
    expect(await analyzeVerification('v1')).toEqual({ ok: false, error: 'Analyse déjà en cours.' });
    expect(askGemini).not.toHaveBeenCalled();
  });

  it('introuvable', async () => {
    prismaMock.serviceVerification.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.serviceVerification.count.mockResolvedValue(0);
    expect(await analyzeVerification('v9')).toEqual({ ok: false, error: 'Vérification introuvable.' });
  });

  it('numéro PE absent de la base, sans notes : incertain, sans IA', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({ ...row, serviceAddress: null });
    expect(await analyzeVerification('v1')).toEqual({ ok: true, verdict: 'UNCERTAIN', usedAi: false });
    expect(getOptimoCompletionDetails).not.toHaveBeenCalled();
    expect(askGemini).not.toHaveBeenCalled();
    expect(lastUpdate()).toMatchObject({ status: 'DONE', verdict: 'UNCERTAIN', model: null, promptVersion: null });
  });

  it('tâche saisie dans OptimoRoute (sans numéro PE), sans notes : incertain, sans IA', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({ ...row, addressNumber: null, serviceAddress: null });
    expect(await analyzeVerification('v1')).toEqual({ ok: true, verdict: 'UNCERTAIN', usedAi: false });
    expect(getOptimoCompletionDetails).not.toHaveBeenCalled();
    expect(askGemini).not.toHaveBeenCalled();
    expect(lastUpdate().summary).toContain('saisie directement dans OptimoRoute');
  });

  it('aucune photo : incertain, sans IA', async () => {
    getOptimoCompletionDetails.mockResolvedValue(completion([]));
    expect(await analyzeVerification('v1')).toEqual({ ok: true, verdict: 'UNCERTAIN', usedAi: false });
    expect(askGemini).not.toHaveBeenCalled();
  });

  it('tâche saisie dans OptimoRoute avec notes : Gemini analyse d’après les notes et la nomenclature', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({
      ...row,
      addressNumber: null,
      serviceAddress: null,
      orderNotes: '  KIT MAXIME TREMBLAY + AJOUT VENDU (au sol)  ',
    });

    expect(await analyzeVerification('v1')).toEqual({ ok: true, verdict: 'PASS', usedAi: true });
    const request = askGemini.mock.calls[0][0];
    expect(request.prompt).toContain('NOTES DE LA TÂCHE (aucun formulaire du client)');
    expect(request.prompt).toContain('KIT MAXIME TREMBLAY + AJOUT VENDU (au sol)');
    expect(request.instructions).toContain('NOMENCLATURE DES NOTES');
    expect(lastUpdate()).toMatchObject({ status: 'DONE', promptVersion: 'v1-notes' });
  });

  it('numéro PE absent de la base mais notes présentes : analyse d’après les notes', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({ ...row, serviceAddress: null, orderNotes: 'REDRESSER ANNIE' });
    expect(await analyzeVerification('v1')).toEqual({ ok: true, verdict: 'PASS', usedAi: true });
    expect(askGemini.mock.calls[0][0].prompt).toContain('REDRESSER ANNIE');
  });

  it('notes : le téléphone d’un rendez-vous n’est pas envoyé à Gemini', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({
      ...row,
      addressNumber: null,
      serviceAddress: null,
      orderNotes: 'KIT ANNIE **FENÊTRE INTÉRIEUR AVEC RDV** (514-555-0172)',
    });
    await analyzeVerification('v1');
    expect(askGemini.mock.calls[0][0].prompt).not.toContain('555');
  });

  it('avec formulaire : les notes ne remplacent pas la demande du client', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockResolvedValue({ ...row, orderNotes: 'KIT ANNIE' });
    await analyzeVerification('v1');
    const request = askGemini.mock.calls[0][0];
    expect(request.prompt).toContain('Installation demandée');
    expect(request.instructions).not.toContain('NOMENCLATURE DES NOTES');
    expect(lastUpdate()).toMatchObject({ promptVersion: 'v1' });
  });

  it.each([
    ['OptimoRoute en panne', () => getOptimoCompletionDetails.mockResolvedValue({ ok: false, error: 'fetch failed' }), 'OptimoRoute : fetch failed'],
    ['tâche absente chez OptimoRoute', () => getOptimoCompletionDetails.mockResolvedValue({ ok: true, orders: [{ id: 'opt-1', success: false, code: 'ERR_ORD_NOT_FOUND' }] }), 'OptimoRoute : ERR_ORD_NOT_FOUND'],
    ['photos illisibles', () => downloadPhotos.mockResolvedValue({ ok: false, error: 'Aucune photo n’a pu être téléchargée' }), 'Aucune photo n’a pu être téléchargée'],
    ['Gemini en erreur', () => askGemini.mockResolvedValue({ ok: false, error: '429 quota' }), 'Gemini : 429 quota'],
    ['JSON invalide', () => askGemini.mockResolvedValue({ ok: true, text: 'pas du json', model: 'm', inputTokens: 1, outputTokens: 1 }), 'Gemini : réponse hors du format attendu'],
    ['JSON hors schéma', () => askGemini.mockResolvedValue({ ok: true, text: '{"verdict":"OK"}', model: 'm', inputTokens: 1, outputTokens: 1 }), 'Gemini : réponse hors du format attendu'],
  ])('%s : statut ERROR, verrou libéré, nouvel essai plus tard', async (_, setup, error) => {
    setup();
    expect(await analyzeVerification('v1')).toEqual({ ok: false, error });
    expect(lastUpdate()).toMatchObject({ status: 'ERROR', lastError: error, lockedAt: null });
    expect(lastUpdate().nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('exception inattendue : statut ERROR, jamais bloqué en PROCESSING', async () => {
    prismaMock.serviceVerification.findUniqueOrThrow.mockRejectedValue(new Error('connexion perdue'));
    expect(await analyzeVerification('v1')).toEqual({ ok: false, error: 'connexion perdue' });
    expect(lastUpdate()).toMatchObject({ status: 'ERROR', lockedAt: null });
  });
});