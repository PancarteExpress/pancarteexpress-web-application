import 'server-only';
import type { ServiceType } from '@prisma/client';
import { describeServiceDetailsText } from '@/features/services/utils/serviceDetailsText';
import { servicesTranslator } from '@/lib/i18n/looseTranslator';
import { formatAddressNumber } from '@/lib/services/addressNumber';

export type ExpectedAddress = {
  addressNumber: number;
  kind: 'civicAddress' | 'terrain';
  streetNumber: string | null;
  streetName: string | null;
  apartment: string | null;
  city: string;
  description: string | null;
  nearbyAddress: string | null;
  additionalInfo: string | null;
  services: { type: ServiceType; details: unknown }[];
};

/**
 * « Ce qui était demandé », en français, pour l'IA : même texte que le courriel interne du numéro PE
 * (phrases complètes, plus claires pour l'IA que les notes abrégées d'OptimoRoute).
 * Tâche « -R » : seulement le retrait de l'affiche de visite libre.
 */
export function describeExpectedService(address: ExpectedAddress, isOpenHouseRemoval: boolean): string {
  const t = servicesTranslator('fr');
  const lines = [`Numéro de demande : ${formatAddressNumber(address.addressNumber)}`, `Adresse : ${formatAddress(address)}`];

  if (isOpenHouseRemoval) {
    lines.push(
      '',
      'TÂCHE : RETRAIT DE L’AFFICHE DE VISITE LIBRE',
      'L’employé devait retirer l’affiche « visite libre » ajoutée à la pancarte pour la visite libre.',
      'La pancarte principale doit rester en place.',
    );
    return lines.join('\n');
  }

  for (const service of address.services) {
    const details = describeServiceDetailsText(service.type, service.details, t, 'fr');
    lines.push('', t(`serviceTypes.${service.type}`).toUpperCase(), ...(details ?? ['Détails illisibles.']));
  }

  const info = address.additionalInfo?.trim();
  if (info) lines.push('', 'PRÉCISIONS DU CLIENT', info);

  return lines.join('\n');
}

function formatAddress(a: ExpectedAddress): string {
  if (a.kind === 'terrain') {
    return [a.description, a.nearbyAddress && `près de ${a.nearbyAddress}`, a.city].filter(Boolean).join(', ');
  }
  const street = [a.streetNumber, a.streetName].filter(Boolean).join(' ');
  return [a.apartment ? `${street}, app. ${a.apartment}` : street, a.city].filter(Boolean).join(', ');
}