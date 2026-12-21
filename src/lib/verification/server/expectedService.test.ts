import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { describeExpectedService, type ExpectedAddress } from './expectedService';

const address: ExpectedAddress = {
  addressNumber: 11320,
  kind: 'civicAddress',
  streetNumber: '1599',
  streetName: 'Rue Roosevelt',
  apartment: null,
  city: 'Saint-Hubert',
  description: null,
  nearbyAddress: null,
  additionalInfo: '  Côté gauche de l’entrée  ',
  services: [{ type: 'installation', details: { illisible: true } }],
};

describe('describeExpectedService', () => {
  it('numéro, adresse, services et précisions du client', () => {
    const text = describeExpectedService(address, false);
    expect(text).toContain('Numéro de demande : PE-11320');
    expect(text).toContain('Adresse : 1599 Rue Roosevelt, Saint-Hubert');
    expect(text).toContain('PRÉCISIONS DU CLIENT\nCôté gauche de l’entrée');
  });

  it('détails illisibles : signalés plutôt que d’échouer', () => {
    const text = describeExpectedService({ ...address, services: [{ type: 'installation', details: null }] }, false);
    expect(text).toContain('INSTALLATION\nDétails illisibles.');
  });

  it('tâche -R : seulement le retrait de l’affiche de visite libre', () => {
    const text = describeExpectedService(address, true);
    expect(text).toContain('RETRAIT DE L’AFFICHE DE VISITE LIBRE');
    expect(text).not.toContain('PRÉCISIONS DU CLIENT');
  });

  it('terrain : description, adresse proche et ville', () => {
    const text = describeExpectedService(
      { ...address, kind: 'terrain', streetNumber: null, streetName: null, description: 'Lot boisé', nearbyAddress: '100 Rang 2' },
      false,
    );
    expect(text).toContain('Adresse : Lot boisé, près de 100 Rang 2, Saint-Hubert');
  });
});