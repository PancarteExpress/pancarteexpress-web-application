import 'server-only';
import { OPTIMO_SUCCESS, type OptimoCompletion, type OptimoEvent } from '../completion.schema';
import { isOwnEnvironmentTask, parseTaskOrderNo } from '../environment';
import { getOptimoCompletionDetails, getOptimoEvents, getOptimoOrders, type OptimoOrderRef } from './client';

export type CompletedTaskPhoto = { url: string; type: string | null };

/** Une tâche terminée avec succès par un employé, prête à être vérifiée */
export type CompletedTask = {
  /** Identifiant interne OptimoRoute (orderId de l'événement) : seule clé sûre, un orderNo pouvant être en double */
  optimoId: string | null;
  /**
   * Numéro OptimoRoute tel quel, null si vide
   */
  orderNo: string | null;
  /** Numéro PE de la ServiceAddress (11320) ; null pour une tâche qui ne vient pas du site */
  addressNumber: number | null;
  /** Tâche « PE-n-R » : retrait du lundi après une visite libre */
  isOpenHouseRemoval: boolean;
  /** data.status de get_completion_details (en principe « success ») ; null si introuvable */
  status: string | null;
  /** Heure de fin (UTC, ISO 8601) : endTime de la complétion, sinon heure de l'événement */
  completedAt: string | null;
  /** Notes de la tâche, écrites à sa création (par le site ou par l'employé de bureau) */
  orderNotes: string | null;
  /** Note du chauffeur, prise à la fin du service (preuve de livraison) */
  note: string | null;
  /** Distance (m) entre l'employé et l'adresse à la fin du service (sinon au début) ; null si inconnue */
  distanceMeters: number | null;
  /** URL temporaires (jeton inclus, au moins 5 jours) : à copier dans le Blob avant d'expirer */
  photos: CompletedTaskPhoto[];
  /** Erreur propre à cette tâche (ex. ERR_ORD_NOT_FOUND, ERR_MULTIPLE_ORD_FOUND) ; les autres ne sont pas touchées */
  error: string | null;
};

export type CompletedTasksResult =
  | {
      ok: true;
      /** À conserver et renvoyer au prochain appel ; null seulement si OptimoRoute n'en a jamais donné */
      tag: string | null;
      /** > 0 : d'autres événements attendent ; rappeler tout de suite avec le nouveau tag */
      remainingEvents: number;
      tasks: CompletedTask[];
      /** Réponses brutes, pour la page de test seulement */
      raw: { events: OptimoEvent[]; completions: OptimoCompletion[] };
    }
  | { ok: false; error: string };

/**
 * Lit les nouveaux événements d'OptimoRoute et renvoie TOUTES les tâches terminées avec succès
 * (« Completed »), de CET environnement seulement (voir isOwnEnvironmentTask), avec leurs photos.
 * Les tâches « PE-… » du site sont décodées (numéro PE, retrait -R) ; les autres gardent leur numéro libre.
 *
 * Tout ou rien : si un des deux appels échoue, on renvoie une erreur et l'appelant
 * ne doit PAS avancer son tag ; les mêmes événements seront relus au prochain passage.
 */
export async function fetchCompletedTasks(afterTag?: string): Promise<CompletedTasksResult> {
  const events = await getOptimoEvents(afterTag);
  if (!events.ok) return { ok: false, error: `get_events : ${events.error}` };

  // Dernier événement « success » par tâche (les événements peuvent arriver dans le désordre).
  // Clé : l'id OptimoRoute ; à défaut, le numéro (deux tâches peuvent partager un même numéro).
  const successByTask = new Map<string, OptimoEvent>();
  for (const event of events.events) {
    if (event.event !== OPTIMO_SUCCESS || !isOwnEnvironmentTask(event.orderNo)) continue;
    const key = taskKey(event);
    if (!key) continue; // ni id ni numéro : impossible d'interroger OptimoRoute
    const previous = successByTask.get(key);
    if (!previous || (event.unixTimestamp ?? 0) >= (previous.unixTimestamp ?? 0)) {
      successByTask.set(key, event);
    }
  }

  const taskEvents = [...successByTask.values()];
  const refs = taskEvents.map((event): OptimoOrderRef => {
    const id = optimoIdOf(event);
    return id ? { id } : { orderNo: event.orderNo! }; // taskKey garantit un numéro sans id
  });
  const details = await getOptimoCompletionDetails(refs);
  if (!details.ok) return { ok: false, error: `get_completion_details : ${details.error}` };

  const orders = await getOptimoOrders(refs);
  if (!orders.ok) return { ok: false, error: `get_orders : ${orders.error}` };

  // Chaque entrée de la réponse reprend la clé utilisée dans la requête (id ou orderNo)
  const completionByKey = new Map<string, OptimoCompletion>();
  for (const completion of details.orders) {
    const key = completion.id ?? completion.orderNo;
    if (key) completionByKey.set(key, completion);
  }

  const notesByKey = new Map<string, string>();
  for (const order of orders.orders) {
    const key = order.id ?? order.orderNo;
    const notes = order.success ? order.data?.notes?.trim() : null;
    if (key && notes) notesByKey.set(key, notes);
  }

  const tasks = taskEvents.map((event): CompletedTask => {
    const parsed = event.orderNo ? parseTaskOrderNo(event.orderNo) : null; // null : tâche hors site
    const completion = completionByKey.get(taskKey(event)!);
    const data = completion?.success ? completion.data : null;

    return {
      optimoId: optimoIdOf(event),
      orderNo: event.orderNo || null,
      addressNumber: parsed?.addressNumber ?? null,
      isOpenHouseRemoval: parsed?.isOpenHouseRemoval ?? false,
      status: data?.status ?? null,
      completedAt: data?.endTime?.utcTime ?? event.utcTime ?? null,
      orderNotes: notesByKey.get(taskKey(event)!) ?? null,
      note: data?.form?.note ?? null,
      distanceMeters: data?.endPosition?.distanceToLocation ?? data?.startPosition?.distanceToLocation ?? null,
      photos: (data?.form?.images ?? []).map((img) => ({ url: img.url, type: img.type ?? null })),
      error: completionError(completion),
    };
  });

  return {
    ok: true,
    tag: events.tag,
    remainingEvents: events.remainingEvents,
    tasks,
    raw: { events: events.events, completions: details.orders },
  };
}

function completionError(completion: OptimoCompletion | undefined): string | null {
  if (!completion) return 'Absente de la réponse de get_completion_details';
  if (!completion.success) return `${completion.code ?? 'ERR'} : ${completion.message ?? ''}`.trim();
  if (!completion.data) return 'Réponse sans data';
  return null;
}

function optimoIdOf(event: OptimoEvent): string | null {
  return event.orderId ?? event.id ?? null;
}

/** Clé d'une tâche : son id OptimoRoute, sinon son numéro ; null si elle n'a ni l'un ni l'autre */
function taskKey(event: OptimoEvent): string | null {
  return optimoIdOf(event) ?? (event.orderNo || null);
}