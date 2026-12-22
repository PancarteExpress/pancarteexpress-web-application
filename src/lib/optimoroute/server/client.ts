import 'server-only';
import * as z from 'zod';
import type { OptimoPriority } from '../scheduling';
import type { IsoDate } from '../calendar';
import {
  optimoCompletionResponseSchema,
  optimoEventsResponseSchema,
  optimoOrdersResponseSchema,
  type OptimoCompletion,
  type OptimoEvent,
  type OptimoOrder,
} from '../completion.schema';
 
const BASE_URL = 'https://api.optimoroute.com/v1';
const API_URL = `${BASE_URL}/create_order`;
const TIMEOUT_MS = 15_000;
/** Limite de la doc pour get_completion_details */
export const MAX_COMPLETION_ORDERS = 500;
 
export type OptimoOrderPayload = {
  operation: 'SYNC';
  orderNo: string;
  type: 'T';
  date: IsoDate;
  location: { address: string; locationName: string; acceptPartialMatch?: boolean };
  notes: string;
  priority: OptimoPriority;
  email?: string;
  phone?: string;
  customField1?: string;
  customField2?: string;
  customField3?: string;
};
 
const responseSchema = z.object({
  success: z.boolean(),
  id: z.string().optional(),
  code: z.string().optional(),
  message: z.string().optional(),
});
 
export type OptimoResult = { ok: true; id: string | null } | { ok: false; error: string };
 
export async function sendOptimoOrder(payload: OptimoOrderPayload): Promise<OptimoResult> {
  const key = process.env.OPTIMOROUTE_API_KEY;
  if (!key) return { ok: false, error: 'OPTIMOROUTE_API_KEY manquante' };
 
  try {
    const res = await fetch(`${API_URL}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
 
    const parsed = responseSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) return { ok: false, error: `HTTP ${res.status} : réponse illisible` };
    if (!parsed.data.success) {
      return { ok: false, error: `${parsed.data.code ?? 'ERR'} : ${parsed.data.message ?? ''}`.trim() };
    }
    return { ok: true, id: parsed.data.id ?? null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur réseau' };
  }
}
 
// ─── Lecture : événements et détails de fin de tâche (vérification IA) ───
 
type OptimoRead<T> = ({ ok: true } & T) | { ok: false; error: string };
 
/**
 * Appel commun aux lectures. La clé est dans l'URL (exigence de l'API) :
 * ne jamais journaliser l'URL ni la renvoyer dans un message d'erreur.
 */
async function readOptimo<S extends z.ZodType<{ success: boolean; code?: string | null; message?: string | null }>>(
  path: string,
  params: Record<string, string>,
  schema: S,
  body?: unknown,
  /** Vrai si success = false concerne toute la requête ; par défaut, toujours */
  isGlobalFailure: (data: z.infer<S>) => boolean = () => true,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; error: string }> {
  const key = process.env.OPTIMOROUTE_API_KEY;
  if (!key) return { ok: false, error: 'OPTIMOROUTE_API_KEY manquante' };
 
  const query = new URLSearchParams({ key, ...params });
  try {
    const res = await fetch(`${BASE_URL}/${path}?${query}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
 
    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) return { ok: false, error: `HTTP ${res.status} : réponse illisible` };
    if (!parsed.data.success && isGlobalFailure(parsed.data)) {
      return { ok: false, error: `${parsed.data.code ?? 'ERR'} : ${parsed.data.message ?? ''}`.trim() };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur réseau' };
  }
}
 
/**
 * Événements des routes en cours (au plus 500 par appel).
 * Sans afterTag : depuis le début des routes actives. Renvoyer le tag reçu au prochain appel.
 * Les événements peuvent arriver dans le désordre (appareil hors ligne synchronisé plus tard).
 */
export async function getOptimoEvents(
  afterTag?: string,
): Promise<OptimoRead<{ events: OptimoEvent[]; tag: string | null; remainingEvents: number }>> {
  const result = await readOptimo('get_events', { after_tag: afterTag ?? '' }, optimoEventsResponseSchema);
  if (!result.ok) return result;
  return {
    ok: true,
    events: result.data.events,
    tag: result.data.tag ?? afterTag ?? null,
    remainingEvents: result.data.remainingEvents ?? 0,
  };
}
 
/**
 * Tâche OptimoRoute désignée par son identifiant interne (id, sûr) ou par son numéro (orderNo).
 * Un orderNo peut correspondre à plusieurs tâches (ERR_MULTIPLE_ORD_FOUND, ex. tâche dupliquée
 * dans OptimoRoute) : préférer l'id, fourni par les événements (orderId).
 */
export type OptimoOrderRef = { id: string } | { orderNo: string };
 
/**
 * Détails de fin de tâche (statut, heures, photos). Une entrée par référence, qui reprend
 * la clé utilisée (id ou orderNo). Une entrée en échec (ERR_ORD_NOT_FOUND, ERR_MULTIPLE_ORD_FOUND)
 * n'invalide pas les autres : OptimoRoute met alors success = false à la racine, qu'on ignore
 * tant que la liste orders est présente.
 */
export async function getOptimoCompletionDetails(
  refs: OptimoOrderRef[],
): Promise<OptimoRead<{ orders: OptimoCompletion[] }>> {
  if (refs.length === 0) return { ok: true, orders: [] };
  if (refs.length > MAX_COMPLETION_ORDERS) {
    return { ok: false, error: `Au plus ${MAX_COMPLETION_ORDERS} tâches par appel` };
  }
 
  const result = await readOptimo(
    'get_completion_details',
    {},
    optimoCompletionResponseSchema,
    { orders: refs },
    (data) => data.orders.length === 0,
  );
  if (!result.ok) return result;
  return { ok: true, orders: result.data.orders };
}
 
/**
 * Tâches telles qu'elles ont été créées (get_orders) : sert à lire leurs notes de création,
 * écrites par le site ou par l'employé de bureau. Mêmes règles que getOptimoCompletionDetails :
 * au plus 500 références, une entrée en échec n'invalide pas les autres.
 */
export async function getOptimoOrders(refs: OptimoOrderRef[]): Promise<OptimoRead<{ orders: OptimoOrder[] }>> {
  if (refs.length === 0) return { ok: true, orders: [] };
  if (refs.length > MAX_COMPLETION_ORDERS) {
    return { ok: false, error: `Au plus ${MAX_COMPLETION_ORDERS} tâches par appel` };
  }

  const result = await readOptimo(
    'get_orders',
    {},
    optimoOrdersResponseSchema,
    { orders: refs },
    (data) => data.orders.length === 0,
  );
  if (!result.ok) return result;
  return { ok: true, orders: result.data.orders };
}