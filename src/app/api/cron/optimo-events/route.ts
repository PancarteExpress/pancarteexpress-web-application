import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/server/cronAuth';
import { fetchCompletedTasks } from '@/lib/optimoroute/server/completedTasks';
 
/**
 * Vérification IA, étape « lecture » : tâches terminées dans OptimoRoute, avec leurs photos.
 *
 * PAS ENCORE PLANIFIÉE dans vercel.json : sans curseur en base (SyncCursor), la route ne sait pas
 * où elle s'était arrêtée. D'ici là, on l'appelle à la main, avec ?after_tag=<tag> pour reprendre :
 *   curl -H "Authorization: Bearer $CRON_SECRET" "https://<preview>/api/cron/optimo-events?after_tag=..."
 *
 * Ne renvoie ni ne journalise les URL des photos (jetons temporaires) : seulement leur nombre.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
 
  const afterTag = new URL(request.url).searchParams.get('after_tag') ?? undefined;
  const result = await fetchCompletedTasks(afterTag);
 
  if (!result.ok) {
    // Le tag ne doit pas avancer : les mêmes événements seront relus au prochain passage
    console.error('[optimo-events] Échec', result.error);
    return NextResponse.json({ error: 'optimoFailed', detail: result.error }, { status: 502 });
  }
 
  const summary = {
    tag: result.tag,
    remainingEvents: result.remainingEvents,
    tasks: result.tasks.map((task) => ({
      orderNo: task.orderNo,
      status: task.status,
      completedAt: task.completedAt,
      photoCount: task.photos.length,
      error: task.error,
    })),
  };
  console.info('[optimo-events] Terminé', { ...summary, tasks: summary.tasks.length });
  return NextResponse.json(summary);
}
 