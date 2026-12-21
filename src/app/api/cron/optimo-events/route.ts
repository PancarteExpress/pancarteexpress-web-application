import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/server/cronAuth';
import { syncCompletedTasks } from '@/lib/verification/server/syncCompletedTasks';

/**
 * Cron Vercel, chaque minute (vercel.json) : enregistre dans ServiceVerification
 * les tâches OptimoRoute terminées depuis le dernier passage (curseur dans SyncCursor).
 * Vercel n'exécute les crons que sur le déploiement de Production.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const result = await syncCompletedTasks();

  if (!result.ok) {
    // Le curseur n'a pas avancé pour le lot en échec : il sera relu au prochain passage
    console.error('[optimo-events] Échec', result);
    return NextResponse.json({ error: 'optimoFailed', detail: result.error, saved: result.saved }, { status: 502 });
  }

  if (result.saved > 0 || result.skipped > 0 || result.remainingEvents > 0) {
    console.info('[optimo-events]', result);
  }
  return NextResponse.json(result);
}