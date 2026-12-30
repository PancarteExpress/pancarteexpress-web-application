import * as z from 'zod';

/** À augmenter à chaque changement des consignes : permet de comparer les verdicts d'une version à l'autre */
export const PROMPT_VERSION = 'v1';

/** Analyse d'après les notes de la tâche seulement (aucun formulaire du client) : consignes + nomenclature */
export const NOTES_PROMPT_VERSION = 'v1-notes';

/** Réponse attendue de l'IA, imposée à Gemini (responseJsonSchema) puis revalidée ici */
export const aiVerdictSchema = z.object({
  verdict: z.enum(['PASS', 'FAIL', 'UNCERTAIN']),
  /** 0 à 1 */
  confidence: z.number().min(0).max(1),
  /** Une ou deux phrases, en français */
  summary: z.string().min(1).max(1500),
  findings: z
    .array(
      z.object({
        criterion: z.string().min(1).max(200),
        expected: z.string().max(500),
        observed: z.string().max(500),
        ok: z.boolean(),
      }),
    )
    .max(30),
});

export type AiVerdict = z.infer<typeof aiVerdictSchema>;
export type AiFinding = AiVerdict['findings'][number];

/** Version JSON Schema envoyée à Gemini (sans la clé $schema, inutile pour l'API) */
export const aiVerdictJsonSchema: Record<string, unknown> = Object.fromEntries(
  Object.entries(z.toJSONSchema(aiVerdictSchema)).filter(([key]) => key !== '$schema'),
);