import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getOptimoCompletionDetails } from '@/lib/optimoroute/server/client';
import { aiVerdictJsonSchema, aiVerdictSchema, NOTES_PROMPT_VERSION, PROMPT_VERSION, type AiVerdict } from '../verdict.schema';
import { describeExpectedService } from './expectedService';
import { downloadPhotos } from './photoDownload';
import { askGemini } from './geminiClient';
import { maskContactInfo, NOTES_INSTRUCTIONS } from './notesGlossary';

/** Une analyse restée « en cours » plus longtemps est considérée comme abandonnée (plantage, délai dépassé) */
export const STALE_LOCK_MS = 5 * 60_000;
/** Délai avant de réessayer une analyse en erreur (cron, étape B) */
const RETRY_DELAY_MS = 15 * 60_000;

export const VERIFICATION_INSTRUCTIONS = `Tu vérifies le travail des installateurs de Pancarte Express, une entreprise québécoise qui installe, retire et corrige des pancartes immobilières pour des courtiers.

Tu reçois :
1. la demande du client (ce que l'employé devait faire) ;
2. les photos prises par l'employé à la fin du service.

Ta tâche : dire si les photos montrent que le service a été fait comme demandé.

Règles :
- Ne juge que ce qui est visible sur les photos. N'invente rien.
- Fais une ligne « findings » par élément important de la demande : présence de la pancarte, type de support (poteau, cadre…), modèle ou format, ajouts demandés (rider, affiche de visite libre, boîte à clés…), emplacement selon les indications, retrait du matériel, etc.
- Si un élément ne peut pas être vérifié sur les photos : ok = false et observed = « Non visible sur les photos ».
- verdict = "FAIL" seulement si une photo montre clairement un écart avec la demande (pancarte absente, mauvais modèle, élément demandé manquant, matériel non retiré…).
- verdict = "PASS" si les éléments importants sont visibles et conformes.
- verdict = "UNCERTAIN" si un élément important ne peut pas être vérifié, ou si les photos sont floues, sombres ou ne montrent pas la pancarte.
- confidence : ta confiance dans le verdict, de 0 à 1.
- Ignore la neige, la météo, la qualité du terrain et les informations de facturation. Les photos et noms de courtiers sur les pancartes sont normaux.
- Réponds en français : summary en une ou deux phrases.`;

const verificationForAnalysisSelect = {
  id: true,
  optimoId: true,
  addressNumber: true,
  isOpenHouseRemoval: true,
  orderNotes: true,
  serviceAddress: {
    select: {
      addressNumber: true,
      kind: true,
      streetNumber: true,
      streetName: true,
      apartment: true,
      city: true,
      description: true,
      nearbyAddress: true,
      additionalInfo: true,
      services: { where: { status: { not: 'CANCELLED' } }, select: { type: true, details: true } },
    },
  },
} satisfies Prisma.ServiceVerificationSelect;

export type AnalysisResult =
  | { ok: true; verdict: AiVerdict['verdict']; usedAi: boolean }
  | { ok: false; error: string };

/**
 * Analyse une tâche terminée : demande du client + photos → verdict de l'IA, enregistré dans ServiceVerification.
 * Réservation par updateMany conditionnel : deux analyses de la même tâche ne peuvent pas tourner en même temps.
 * Ne modifie jamais Service.status : la décision finale revient au superAdmin.
 */
export async function analyzeVerification(id: string): Promise<AnalysisResult> {
  const now = new Date();
  const { count } = await prisma.serviceVerification.updateMany({
    where: {
      id,
      OR: [{ status: { not: 'PROCESSING' } }, { lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } }],
    },
    data: { status: 'PROCESSING', lockedAt: now, attempts: { increment: 1 } },
  });
  if (count === 0) {
    const exists = await prisma.serviceVerification.count({ where: { id } });
    return { ok: false, error: exists ? 'Analyse déjà en cours.' : 'Vérification introuvable.' };
  }

  try {
    const row = await prisma.serviceVerification.findUniqueOrThrow({
      where: { id },
      select: verificationForAnalysisSelect,
    });

    const notes = row.orderNotes?.trim() || null;
    if (row.addressNumber === null && !notes) {
      return await saveVerdict(id, {
        verdict: 'UNCERTAIN',
        confidence: 0,
        summary: 'Tâche saisie directement dans OptimoRoute (pas de demande sur le site) : comparaison impossible pour l’instant.',
        findings: [],
      });
    }

    if (!row.serviceAddress && !notes) {
      return await saveVerdict(id, {
        verdict: 'UNCERTAIN',
        confidence: 0,
        summary: 'Numéro PE introuvable dans la base : impossible de comparer avec la demande du client.',
        findings: [],
      });
    }

    const details = await getOptimoCompletionDetails([{ id: row.optimoId }]);
    if (!details.ok) return await saveError(id, `OptimoRoute : ${details.error}`);
    const completion = details.orders[0];
    if (!completion?.success) {
      return await saveError(id, `OptimoRoute : ${completion?.code ?? 'tâche introuvable'}`);
    }

    const urls = (completion.data?.form?.images ?? []).map((img) => img.url);
    if (urls.length === 0) {
      return await saveVerdict(id, {
        verdict: 'UNCERTAIN',
        confidence: 0,
        summary: 'Aucune photo prise par l’employé : vérification impossible.',
        findings: [],
      });
    }

    const download = await downloadPhotos(urls);
    if (!download.ok) return await saveError(id, download.error);

    const photosLine = `PHOTOS DE L'EMPLOYÉ : ${download.photos.length} photo(s) jointe(s).`;
    const request = row.serviceAddress
      ? {
          instructions: VERIFICATION_INSTRUCTIONS,
          prompt: `DEMANDE DU CLIENT\n\n${describeExpectedService(row.serviceAddress, row.isOpenHouseRemoval)}\n\n${photosLine}`,
          promptVersion: PROMPT_VERSION,
        }
      : {
          instructions: `${VERIFICATION_INSTRUCTIONS}\n\n${NOTES_INSTRUCTIONS}`,
          prompt: `NOTES DE LA TÂCHE (aucun formulaire du client)\n\n${maskContactInfo(notes ?? '')}\n\n${photosLine}`,
          promptVersion: NOTES_PROMPT_VERSION,
        };
    const gemini = await askGemini({
      instructions: request.instructions,
      prompt: request.prompt,
      photos: download.photos,
      responseJsonSchema: aiVerdictJsonSchema,
    });
    if (!gemini.ok) return await saveError(id, `Gemini : ${gemini.error}`);

    const parsed = aiVerdictSchema.safeParse(safeJson(gemini.text));
    if (!parsed.success) return await saveError(id, 'Gemini : réponse hors du format attendu');

    return await saveVerdict(id, parsed.data, { ...gemini, promptVersion: request.promptVersion });
  } catch (err) {
    return await saveError(id, err instanceof Error ? err.message.slice(0, 500) : 'Erreur inattendue');
  }
}

async function saveVerdict(
  id: string,
  verdict: AiVerdict,
  ai?: { model: string; promptVersion: string; inputTokens: number | null; outputTokens: number | null },
): Promise<AnalysisResult> {
  await prisma.serviceVerification.update({
    where: { id },
    data: {
      status: 'DONE',
      verdict: verdict.verdict,
      confidence: verdict.confidence,
      summary: verdict.summary,
      findings: verdict.findings,
      model: ai?.model ?? null,
      promptVersion: ai?.promptVersion ?? null,
      inputTokens: ai?.inputTokens ?? null,
      outputTokens: ai?.outputTokens ?? null,
      analyzedAt: new Date(),
      lastError: null,
      lockedAt: null,
    },
  });
  return { ok: true, verdict: verdict.verdict, usedAi: ai !== undefined };
}

async function saveError(id: string, error: string): Promise<AnalysisResult> {
  await prisma.serviceVerification.update({
    where: { id },
    data: {
      status: 'ERROR',
      lastError: error,
      lockedAt: null,
      nextAttemptAt: new Date(Date.now() + RETRY_DELAY_MS),
    },
  });
  return { ok: false, error };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}