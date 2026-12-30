import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/** Tâches affichées au superAdmin, les plus récentes d'abord (pagination plus tard) */
export const VERIFICATION_LIST_LIMIT = 100;

const adminVerificationSelect = {
  id: true,
  optimoId: true,
  orderNo: true,
  addressNumber: true,
  isOpenHouseRemoval: true,
  optimoStatus: true,
  completedAt: true,
  orderNotes: true,
  note: true,
  distanceMeters: true,
  photoCount: true,
  fetchError: true,
  status: true,
  verdict: true,
  confidence: true,
  summary: true,
  findings: true,
  analyzedAt: true,
  lastError: true,
  reviewVerdict: true,
  reviewedAt: true,
} satisfies Prisma.ServiceVerificationSelect;

export type AdminVerification = Prisma.ServiceVerificationGetPayload<{ select: typeof adminVerificationSelect }>;

/** toConfirm : pas encore confirmées par un humain (onglet « Analyse Gemini ») ; confirmed : déjà confirmées */
export const VERIFICATION_LIST_FILTERS = ['toConfirm', 'confirmed'] as const;
export type VerificationListFilter = (typeof VERIFICATION_LIST_FILTERS)[number];

/** search : partie du numéro de tâche (« 11713 », « PE-11713 », « 51794 NOTE »), sans tenir compte de la casse */
export function listVerificationsForAdmin(
  filter: VerificationListFilter = 'toConfirm',
  search = '',
): Promise<AdminVerification[]> {
  return prisma.serviceVerification.findMany({
    where: {
      reviewedAt: filter === 'confirmed' ? { not: null } : null,
      ...(search ? { orderNo: { contains: search, mode: 'insensitive' } } : {}),
    },
    select: adminVerificationSelect,
    // À confirmer : les plus anciennes d'abord (aucune ne sort de la liste sans avoir été confirmée)
    // Confirmées : les dernières confirmations d'abord
    orderBy:
      filter === 'confirmed'
        ? [{ reviewedAt: 'desc' }, { createdAt: 'desc' }]
        : [{ completedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    take: VERIFICATION_LIST_LIMIT,
  });
}

export type MarkReviewedResult = 'ok' | 'notFound' | 'notAnalyzed' | 'alreadyReviewed' | 'changed';

/**
 * Confirmation humaine de la réponse de l'IA : enregistre le verdict de l'IA dans reviewVerdict, avec la date.
 * Seulement après une réponse : un verdict (DONE) ou une panne (ERROR, reviewVerdict reste vide). Une seule fois.
 * L'écriture est conditionnelle : si l'analyse a changé entre la lecture et l'écriture, rien n'est confirmé.
 */
export async function markVerificationReviewed(id: string, now = new Date()): Promise<MarkReviewedResult> {
  const current = await prisma.serviceVerification.findUnique({
    where: { id },
    select: { status: true, verdict: true, reviewedAt: true },
  });
  if (!current) return 'notFound';
  if (current.reviewedAt) return 'alreadyReviewed';
  if (current.status !== 'DONE' && current.status !== 'ERROR') return 'notAnalyzed';

  const { count } = await prisma.serviceVerification.updateMany({
    where: { id, status: current.status, verdict: current.verdict, reviewedAt: null },
    data: { reviewVerdict: current.status === 'DONE' ? current.verdict : null, reviewedAt: now },
  });
  return count === 1 ? 'ok' : 'changed';
}