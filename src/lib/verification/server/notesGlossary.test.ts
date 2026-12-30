import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { maskContactInfo } = await import('./notesGlossary');

describe('maskContactInfo', () => {
  it.each([
    ['KIT ANNIE **BALCON AVEC RDV** (514-555-0172)', 'KIT ANNIE **BALCON AVEC RDV** ([téléphone])'],
    ['RDV (514) 555 0172 ou +1 438.555.0199', 'RDV [téléphone] ou [téléphone]'],
    ['RDV (annie.robert@exemple.ca)', 'RDV ([courriel])'],
  ])('masque les coordonnées (%s)', (notes, masked) => {
    expect(maskContactInfo(notes)).toBe(masked);
  });

  it.each(['AJOUT VENDU **BALCON VIA BAC - À PLAT** (2408)', 'BAC0123 NATASHA FOURNIER [thermopompe]', 'POTEAU 48" + 2x KIT'])(
    'garde les codes et quantités (%s)',
    (notes) => {
      expect(maskContactInfo(notes)).toBe(notes);
    },
  );
});