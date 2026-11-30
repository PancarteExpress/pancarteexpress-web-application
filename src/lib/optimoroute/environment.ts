/**
 * Seul le déploiement de production envoie des tâches « réelles ».
 * Local (VERCEL_ENV absent) et Preview : tâches marquées TEST, numéro préfixé.
 * Lu à chaque appel (et non une seule fois au chargement) pour pouvoir le simuler dans les tests.
 */
export const isProductionDeploy = (): boolean => process.env.VERCEL_ENV === "production";

const TEST_PREFIX = "TEST-";
const TEST_NOTE = "⚠️ TEST — NE PAS EFFECTUER";

/** « TEST-PE-11320 » hors prod : SYNC ne touche jamais une vraie tâche du même numéro */
export function taskOrderNo(orderNo: string): string {
  return isProductionDeploy() ? orderNo : `${TEST_PREFIX}${orderNo}`;
}

/** Avertissement en tête hors prod ; le reste est identique à l'aperçu */
export function taskNotes(notes: string): string {
  return isProductionDeploy() ? notes : `${TEST_NOTE}\n${notes}`;
}