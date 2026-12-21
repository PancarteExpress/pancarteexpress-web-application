import { describe, expect, it } from 'vitest';
import { aiVerdictJsonSchema, aiVerdictSchema } from './verdict.schema';

describe('aiVerdictSchema', () => {
  const valid = {
    verdict: 'PASS',
    confidence: 0.9,
    summary: 'Pancarte installée sur poteau, rider visible.',
    findings: [{ criterion: 'Pancarte présente', expected: 'Pancarte sur poteau', observed: 'Visible', ok: true }],
  };

  it('accepte une réponse conforme', () => {
    expect(aiVerdictSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['verdict inconnu', { ...valid, verdict: 'OK' }],
    ['confiance hors bornes', { ...valid, confidence: 1.2 }],
    ['résumé vide', { ...valid, summary: '' }],
    ['ok absent', { ...valid, findings: [{ criterion: 'x', expected: '', observed: '' }] }],
  ])('refuse : %s', (_, value) => {
    expect(aiVerdictSchema.safeParse(value).success).toBe(false);
  });

  it('schéma JSON pour Gemini : objet, sans $schema, champs requis', () => {
    expect(aiVerdictJsonSchema).not.toHaveProperty('$schema');
    expect(aiVerdictJsonSchema).toMatchObject({
      type: 'object',
      required: ['verdict', 'confidence', 'summary', 'findings'],
    });
  });
});