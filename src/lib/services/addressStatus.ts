import type { ServiceStatus } from '@prisma/client';

export type AddressStatus = 'inProgress' | 'completed' | 'cancelled';

/**
 * Statut résumé d'une adresse (PE) à partir de ses services, pour le client :
 * - au moins un service à planifier ou planifié → en cours ;
 * - tous annulés → annulé ;
 * - sinon (tous terminés, ou terminés et annulés) → terminé.
 * Aucun service → null (pas de pastille).
 */
export function getAddressStatus(services: readonly { status: ServiceStatus }[]): AddressStatus | null {
  if (services.length === 0) return null;
  if (services.some((s) => s.status === 'TO_SCHEDULE' || s.status === 'SCHEDULED')) return 'inProgress';
  if (services.every((s) => s.status === 'CANCELLED')) return 'cancelled';
  return 'completed';
}