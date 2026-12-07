import { describe, expect, it } from 'vitest';
import { getAddressStatus } from './addressStatus';

const s = (...statuses: Parameters<typeof getAddressStatus>[0][number]['status'][]) =>
  statuses.map((status) => ({ status }));

describe('getAddressStatus', () => {
  it('aucun service → null', () => expect(getAddressStatus([])).toBeNull());
  it('à planifier → en cours', () => expect(getAddressStatus(s('TO_SCHEDULE'))).toBe('inProgress'));
  it('planifié → en cours', () => expect(getAddressStatus(s('SCHEDULED'))).toBe('inProgress'));
  it('un service encore en cours l’emporte', () =>
    expect(getAddressStatus(s('COMPLETED', 'SCHEDULED', 'CANCELLED'))).toBe('inProgress'));
  it('tous terminés → terminé', () => expect(getAddressStatus(s('COMPLETED', 'COMPLETED'))).toBe('completed'));
  it('terminé et annulé → terminé', () => expect(getAddressStatus(s('COMPLETED', 'CANCELLED'))).toBe('completed'));
  it('tous annulés → annulé', () => expect(getAddressStatus(s('CANCELLED', 'CANCELLED'))).toBe('cancelled'));
});