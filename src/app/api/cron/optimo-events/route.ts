import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/server/cronAuth';
import { syncCompletedTasks } from '@/lib/verification/server/syncCompletedTasks';
import { analyzePendingVerifications } from '@/lib/verification/server/analyzePending';

/** Analyses IA comprises (photos + Gemini) : laisser de la marge au-delà du budget de 120 s */
export const maxDuration = 300;

/**
 * Cron Vercel, chaque minute (vercel.json) :
 * 1. enregistre dans ServiceVerification les tâches OptimoRoute terminées depuis le dernier passage ;
 * 2. analyse les tâches en attente (si AI_AUTO_ANALYSIS_ENABLED=true).
 * L'étape 2 s'exécute même si l'étape 1 échoue : les tâches déjà enregistrées restent à analyser.
 * Vercel n'exécute les crons que sur le déploiement de Production.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sync = await syncCompletedTasks();
  if (!sync.ok) {
    // Le curseur n'a pas avancé pour le lot en échec : il sera relu au prochain passage
    console.error('[optimo-events] Échec de la synchronisation', sync);
  } else if (sync.saved > 0 || sync.skipped > 0 || sync.remainingEvents > 0) {
    console.info('[optimo-events] Synchronisation', sync);
  }

  const analysis = await analyzePendingVerifications();
  if (analysis.analyzed > 0 || analysis.failed > 0 || analysis.withoutAi > 0) {
    console.info('[optimo-events] Analyses', analysis);
  }

  if (!sync.ok) {
    return NextResponse.json(
      { error: 'optimoFailed', detail: sync.error, saved: sync.saved, analysis },
      { status: 502 },
    );
  }
  return NextResponse.json({ ...sync, analysis });
}