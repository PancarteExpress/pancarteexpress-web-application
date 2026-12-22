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
} satisfies Prisma.ServiceVerificationSelect;

export type AdminVerification = Prisma.ServiceVerificationGetPayload<{ select: typeof adminVerificationSelect }>;

export function listVerificationsForAdmin(): Promise<AdminVerification[]> {
  return prisma.serviceVerification.findMany({
    select: adminVerificationSelect,
    orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: VERIFICATION_LIST_LIMIT,
  });
}