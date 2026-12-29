import 'server-only';
import { prisma } from '@/lib/prisma';
import { analyzeVerification, STALE_LOCK_MS } from './analyzeVerification';

/** Au plus N analyses par passage du cron (une par minute) : garde chaque exécution courte */
export const MAX_ANALYSES_PER_RUN = 5;
/** Une analyse en erreur est réessayée au plus N fois par le cron ; le bouton permet toujours de relancer */
export const MAX_AUTO_ATTEMPTS = 3;
/** Plus de nouvelle analyse après ce délai : la suite au prochain passage */
const TIME_BUDGET_MS = 120_000;

export type AnalyzePendingResult = {
  enabled: boolean;
  analyzed: number;
  failed: number;
  /** Analysées sans IA (tâche saisie dans OptimoRoute, numéro PE introuvable, aucune photo) */
  withoutAi: number;
};

/** Interrupteur : AI_AUTO_ANALYSIS_ENABLED=true sur Vercel (Production) ; coupé par défaut */
export function isAutoAnalysisEnabled(): boolean {
  return process.env.AI_AUTO_ANALYSIS_ENABLED === 'true';
}

/**
 * Analyse automatiquement les tâches en attente, les plus récentes d'abord : nouvelles (PENDING),
 * en erreur à réessayer (ERROR, nextAttemptAt passé, moins de MAX_AUTO_ATTEMPTS essais)
 * et « en cours » abandonnées (PROCESSING trop ancien).
 * Une à la fois : analyzeVerification réserve elle-même chaque tâche, donc deux passages du cron
 * qui se chevauchent n'analysent jamais la même tâche deux fois.
 */
export async function analyzePendingVerifications(now = new Date()): Promise<AnalyzePendingResult> {
  const result: AnalyzePendingResult = { enabled: isAutoAnalysisEnabled(), analyzed: 0, failed: 0, withoutAi: 0 };
  if (!result.enabled) return result;

  const candidates = await prisma.serviceVerification.findMany({
    where: {
      // Une tâche confirmée par un humain n'est plus jamais réanalysée automatiquement
      reviewedAt: null,
      OR: [
        { status: 'PENDING' },
        { status: 'ERROR', nextAttemptAt: { lte: now }, attempts: { lt: MAX_AUTO_ATTEMPTS } },
        { status: 'PROCESSING', lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } },
      ],
    },
    select: { id: true },
    orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: MAX_ANALYSES_PER_RUN,
  });

  const startedAt = Date.now();
  for (const { id } of candidates) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    const analysis = await analyzeVerification(id);
    if (!analysis.ok) result.failed += 1;
    else if (analysis.usedAi) result.analyzed += 1;
    else result.withoutAi += 1;
  }
  return result;
}