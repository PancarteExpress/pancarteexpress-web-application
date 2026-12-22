import 'server-only';
import { prisma } from '@/lib/prisma';
import { fetchCompletedTasks, type CompletedTask } from '@/lib/optimoroute/server/completedTasks';

/** Clé du curseur get_events dans SyncCursor */
export const OPTIMO_EVENTS_CURSOR = 'optimo-events';
/** Lots de 500 événements au plus par appel ; au-delà, la suite au prochain passage du cron */
const MAX_ROUNDS = 3;

export type SyncCompletedTasksResult =
  | { ok: true; saved: number; skipped: number; rounds: number; remainingEvents: number }
  | { ok: false; error: string; saved: number };

/**
 * Lit les tâches terminées dans OptimoRoute depuis le dernier curseur et les enregistre
 * dans ServiceVerification (une ligne par tâche OptimoRoute, clé optimoId).
 *
 * Pour chaque lot, les tâches ET le nouveau curseur sont écrits dans la même transaction :
 * si l'écriture échoue, le curseur n'avance pas et le lot sera relu au prochain passage.
 * Rejouer un lot est sans danger (upsert sur optimoId). Ne touche jamais aux champs de l'analyse IA.
 */
export async function syncCompletedTasks(): Promise<SyncCompletedTasksResult> {
  const cursor = await prisma.syncCursor.findUnique({ where: { key: OPTIMO_EVENTS_CURSOR } });
  let tag = cursor?.value;
  let saved = 0;
  let skipped = 0;
  let remainingEvents = 0;
  let rounds = 0;

  while (rounds < MAX_ROUNDS) {
    rounds += 1;
    const result = await fetchCompletedTasks(tag);
    if (!result.ok) return { ok: false, error: result.error, saved };

    // Sans id OptimoRoute (événement incomplet), on ne peut pas garantir l'unicité : on ignore
    const tasks = result.tasks.filter((t): t is CompletedTask & { optimoId: string } => t.optimoId !== null);
    skipped += result.tasks.length - tasks.length;

    const addressIdByNumber = await findAddressIds(
      tasks.flatMap((t) => (t.addressNumber === null ? [] : [t.addressNumber])),
    );

    await prisma.$transaction([
      ...tasks.map((task) => {
        // Tâche hors site (saisie à la main dans OptimoRoute) : aucune demande à relier
        const serviceAddressId = task.addressNumber === null ? null : (addressIdByNumber.get(task.addressNumber) ?? null);
        const data = toOptimoFields(task, serviceAddressId);
        return prisma.serviceVerification.upsert({
          where: { optimoId: task.optimoId },
          create: { optimoId: task.optimoId, ...data },
          update: data,
        });
      }),
      ...(result.tag
        ? [
            prisma.syncCursor.upsert({
              where: { key: OPTIMO_EVENTS_CURSOR },
              create: { key: OPTIMO_EVENTS_CURSOR, value: result.tag },
              update: { value: result.tag },
            }),
          ]
        : []),
    ]);

    saved += tasks.length;
    tag = result.tag ?? tag;
    remainingEvents = result.remainingEvents;
    if (remainingEvents === 0) break;
  }

  return { ok: true, saved, skipped, rounds, remainingEvents };
}

async function findAddressIds(addressNumbers: number[]): Promise<Map<number, string>> {
  if (addressNumbers.length === 0) return new Map();
  const addresses = await prisma.serviceAddress.findMany({
    where: { addressNumber: { in: [...new Set(addressNumbers)] } },
    select: { id: true, addressNumber: true },
  });
  return new Map(addresses.map((a) => [a.addressNumber, a.id]));
}

/** Champs venant d'OptimoRoute ; rafraîchis à chaque nouvel événement « success » de la tâche */
function toOptimoFields(task: CompletedTask, serviceAddressId: string | null) {
  return {
    orderNo: task.orderNo,
    addressNumber: task.addressNumber,
    serviceAddressId,
    isOpenHouseRemoval: task.isOpenHouseRemoval,
    optimoStatus: task.status,
    completedAt: parseOptimoUtc(task.completedAt),
    orderNotes: task.orderNotes,
    note: task.note,
    distanceMeters: task.distanceMeters,
    photoCount: task.photos.length,
    fetchError: task.error,
  };
}

/** utcTime d'OptimoRoute : « 2026-12-16T16:18:54 », en UTC sans fuseau */
export function parseOptimoUtc(utcTime: string | null): Date | null {
  if (!utcTime) return null;
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(utcTime) ? utcTime : `${utcTime}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}