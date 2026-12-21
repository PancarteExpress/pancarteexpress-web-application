import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateContent, constructorArgs } = vi.hoisted(() => ({ generateContent: vi.fn(), constructorArgs: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
    constructor(args: unknown) {
      constructorArgs(args);
    }
  },
  ThinkingLevel: { LOW: 'LOW' },
}));

import { askGemini, DEFAULT_GEMINI_MODEL } from './geminiClient';

const input = {
  instructions: 'Consignes',
  prompt: 'Demande',
  photos: [{ mimeType: 'image/jpeg', base64: 'AQEB' }],
  responseJsonSchema: { type: 'object' },
};

beforeEach(() => vi.stubEnv('GEMINI_API_KEY', 'cle-test'));
afterEach(() => {
  vi.unstubAllEnvs();
  generateContent.mockReset();
  constructorArgs.mockReset();
});

describe('askGemini', () => {
  it('envoie consignes, texte, photos et schéma ; compte les jetons de réflexion en sortie', async () => {
    generateContent.mockResolvedValue({
      text: '{"verdict":"PASS"}',
      usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 150, thoughtsTokenCount: 50 },
    });

    const result = await askGemini(input);

    expect(constructorArgs).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'cle-test' }));
    expect(generateContent).toHaveBeenCalledWith({
      model: DEFAULT_GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: 'Demande' }, { inlineData: { mimeType: 'image/jpeg', data: 'AQEB' } }] }],
      config: expect.objectContaining({
        systemInstruction: 'Consignes',
        responseMimeType: 'application/json',
        responseJsonSchema: { type: 'object' },
      }),
    });
    expect(result).toEqual({
      ok: true,
      text: '{"verdict":"PASS"}',
      model: DEFAULT_GEMINI_MODEL,
      inputTokens: 1200,
      outputTokens: 200,
    });
  });

  it('GEMINI_MODEL remplace le modèle par défaut', async () => {
    vi.stubEnv('GEMINI_MODEL', 'gemini-4-neon');
    generateContent.mockResolvedValue({ text: '{}' });
    await askGemini(input);
    expect(generateContent.mock.calls[0][0].model).toBe('gemini-4-neon');
  });

  it('clé manquante : aucun appel', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    expect(await askGemini(input)).toEqual({ ok: false, error: 'GEMINI_API_KEY manquante' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('réponse vide : erreur avec la raison', async () => {
    generateContent.mockResolvedValue({ text: undefined, candidates: [{ finishReason: 'SAFETY' }] });
    expect(await askGemini(input)).toEqual({ ok: false, error: 'Réponse vide (SAFETY)' });
  });

  it('exception du SDK : erreur', async () => {
    generateContent.mockRejectedValue(new Error('429 quota'));
    expect(await askGemini(input)).toEqual({ ok: false, error: '429 quota' });
  });
});