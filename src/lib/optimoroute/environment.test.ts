import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTaskOrderNo, taskNotes, taskOrderNo, isOwnEnvironmentTask } from './environment';

describe('marquage des tâches hors prod', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['preview', ''])('préfixe le numéro et les notes (VERCEL_ENV = « %s »)', (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    expect(taskOrderNo('PE-11320')).toBe('TEST-PE-11320');
    expect(taskOrderNo('PE-11320-R')).toBe('TEST-PE-11320-R');
    expect(taskNotes('KIT')).toBe('⚠️ TEST — NE PAS EFFECTUER\nKIT');
  });

  it('laisse tout intact en production', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(taskOrderNo('PE-11320')).toBe('PE-11320');
    expect(taskNotes('KIT')).toBe('KIT');
  });
});

describe('parseTaskOrderNo', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('production : seulement les vraies tâches PE', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(parseTaskOrderNo('PE-11320')).toEqual({ addressNumber: 11320, isOpenHouseRemoval: false });
    expect(parseTaskOrderNo('PE-11320-R')).toEqual({ addressNumber: 11320, isOpenHouseRemoval: true });
    expect(parseTaskOrderNo('TEST-PE-11320')).toBeNull();
  });

  it.each(['preview', ''])('hors prod (VERCEL_ENV = « %s ») : seulement les tâches TEST', (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    expect(parseTaskOrderNo('TEST-PE-11320')).toEqual({ addressNumber: 11320, isOpenHouseRemoval: false });
    expect(parseTaskOrderNo('TEST-PE-11320-R')).toEqual({ addressNumber: 11320, isOpenHouseRemoval: true });
    expect(parseTaskOrderNo('PE-11320')).toBeNull();
  });

  it('inverse exact de taskOrderNo', () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(parseTaskOrderNo(taskOrderNo('PE-11320-R'))).toEqual({ addressNumber: 11320, isOpenHouseRemoval: true });
  });

  it.each(['58812', 'pe-11320', 'PE-', 'PE-11320-X', 'PE-11320 ', 'PE-99999999999'])('rejette « %s »', (taskNo) => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(parseTaskOrderNo(taskNo)).toBeNull();
  });
});

describe('isOwnEnvironmentTask', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['PE-11320', 'PE-11320-R', '51794 NOTE', 'NACELLE', '', null, undefined])(
    'production : accepte toute tâche hors TEST (« %s »)',
    (taskNo) => {
      vi.stubEnv('VERCEL_ENV', 'production');
      expect(isOwnEnvironmentTask(taskNo)).toBe(true);
    },
  );

  it('production : refuse les tâches TEST', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(isOwnEnvironmentTask('TEST-PE-11320')).toBe(false);
  });

  it.each(['preview', ''])('hors prod (VERCEL_ENV = « %s ») : seulement les tâches TEST', (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    expect(isOwnEnvironmentTask('TEST-PE-11320')).toBe(true);
    for (const taskNo of ['PE-11320', '51794 NOTE', '', null]) expect(isOwnEnvironmentTask(taskNo)).toBe(false);
  });
});