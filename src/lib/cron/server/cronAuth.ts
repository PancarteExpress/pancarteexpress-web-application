import 'server-only';
import { timingSafeEqual } from 'node:crypto';
 
/** Vérifie l'en-tête « Authorization: Bearer CRON_SECRET » envoyé par Vercel Cron */
export function isCronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // secret absent : on refuse tout, plutôt que de tout accepter
 
  const received = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
 
  // Comparaison à durée constante : ne révèle pas, par le temps de réponse, combien de caractères sont corrects
  return received.length === expected.length && timingSafeEqual(received, expected);
}
 