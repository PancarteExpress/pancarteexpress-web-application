import { afterEach, describe, expect, it, vi } from 'vitest';
import { taskNotes, taskOrderNo } from './environment';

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