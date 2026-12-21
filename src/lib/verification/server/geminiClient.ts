import 'server-only';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { DownloadedPhoto } from './photoDownload';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const TIMEOUT_MS = 90_000;

export type GeminiResult =
  | { ok: true; text: string; model: string; inputTokens: number | null; outputTokens: number | null }
  | { ok: false; error: string };

/**
 * Un appel Gemini : consignes + texte + photos, réponse JSON imposée par responseJsonSchema.
 * Clé : GEMINI_API_KEY (projet AI Studio au niveau PAYANT : données non réutilisées par Google).
 * Modèle : GEMINI_MODEL, sinon gemini-4-hydrogen.
 */
export async function askGemini(input: {
  instructions: string;
  prompt: string;
  photos: DownloadedPhoto[];
  responseJsonSchema: unknown;
}): Promise<GeminiResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, error: 'GEMINI_API_KEY manquante' };
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS } });
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            { text: input.prompt },
            ...input.photos.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.base64 } })),
          ],
        },
      ],
      config: {
        systemInstruction: input.instructions,
        responseMimeType: 'application/json',
        responseJsonSchema: input.responseJsonSchema,
        // Réflexion courte : suffisante pour comparer une photo à une demande, et moins chère
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const text = response.text;
    if (!text) return { ok: false, error: `Réponse vide (${response.candidates?.[0]?.finishReason ?? 'raison inconnue'})` };

    const usage = response.usageMetadata;
    return {
      ok: true,
      text,
      model,
      inputTokens: usage?.promptTokenCount ?? null,
      // Jetons de réflexion facturés comme des jetons de sortie
      outputTokens:
        usage?.candidatesTokenCount === undefined && usage?.thoughtsTokenCount === undefined
          ? null
          : (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 500) : 'Erreur Gemini' };
  }
}