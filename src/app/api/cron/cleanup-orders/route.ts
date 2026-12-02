import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { cleanupAbandonedOrders } from '@/lib/orders/server/cleanup.service';
import { retryFailedOptimoSyncs } from '@/lib/optimoroute/server/syncOrder';
import { retryUnsentReceipts } from '@/lib/orders/server/receipts.email';
import { notifyEffectiveServiceBlocks } from '@/lib/users/server/serviceBlock.emails';
import { cleanupRateLimitAttempts } from '@/lib/rateLimit/server/rateLimit';
import { processInactiveAccounts } from '@/lib/users/server/inactiveAccounts';

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // secret absent : on refuse tout, plutôt que de tout accepter

  const received = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);

  // Comparaison à durée constante : ne révèle pas, par le temps de réponse, combien de caractères sont corrects
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const result = await cleanupAbandonedOrders().catch((error: unknown) => {
      console.error('[cron] Nettoyage des commandes en échec', error);
      return { cleanupFailed: true };
    });
    // Indépendant du nettoyage : un échec OptimoRoute ne doit pas faire échouer le cron
    const optimoRetried = await retryFailedOptimoSyncs().catch((error: unknown) => {
      console.error('[cron] Réessai OptimoRoute en échec', error);
      return 0;
    });
    const receiptsRetried = await retryUnsentReceipts().catch((error: unknown) => {
      console.error('[cron] Relance des courriels de commande en échec', error);
      return 0;
    });
    const blockNoticesSent = await notifyEffectiveServiceBlocks().catch((error: unknown) => {
      console.error('[cron] Courriels de blocage effectif en échec', error);
      return 0;
    });
    const rateLimitAttemptsDeleted = await cleanupRateLimitAttempts().catch((error: unknown) => {
      console.error('[cron] Nettoyage des tentatives limitées en échec', error);
      return 0;
    });
    const inactiveAccounts = await processInactiveAccounts().catch((error: unknown) => {
      console.error('[cron] Comptes inactifs en échec', error);
      return { inactiveFailed: true };
    });
        const summary = { ...result, optimoRetried, receiptsRetried, blockNoticesSent, rateLimitAttemptsDeleted, ...inactiveAccounts };
    console.info('[cleanup] Terminé', summary);
    return NextResponse.json(summary);
  } catch (error) {
    console.error('[cleanup] Échec', error);
    return NextResponse.json({ error: 'cleanupFailed' }, { status: 500 });
  }
}