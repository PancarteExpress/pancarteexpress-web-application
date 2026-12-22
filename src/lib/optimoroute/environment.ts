import { parseAddressNumber } from "@/lib/services/addressNumber";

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

/**
 * Inverse de taskOrderNo : décode un numéro de tâche OptimoRoute de CET environnement.
 * Prod : « PE-11320 » ou « PE-11320-R ». Hors prod : seulement « TEST-PE-… ».
 * null pour tout le reste (anciennes tâches WooCommerce, tâches de l'autre environnement) :
 * la clé API étant la même partout, une Preview ne doit jamais traiter une vraie tâche.
 */
export function parseTaskOrderNo(
  taskNo: string,
): { addressNumber: number; isOpenHouseRemoval: boolean } | null {
  const prefix = isProductionDeploy() ? "" : TEST_PREFIX;
  if (!taskNo.startsWith(prefix)) return null;
  const match = /^PE-(\d+)(-R)?$/.exec(taskNo.slice(prefix.length));
  if (!match) return null;
  const addressNumber = parseAddressNumber(match[1]);
  return addressNumber === null ? null : { addressNumber, isOpenHouseRemoval: match[2] !== undefined };
}

/**
 * Tâche OptimoRoute à traiter dans CET environnement, quel que soit son numéro.
 * Prod : toutes sauf les « TEST-… », y compris les tâches saisies à la main par l'équipe
 * (« 51794 NOTE », numéro vide…), qui ne viennent pas du site.
 * Hors prod : seulement les « TEST-… », pour qu'une Preview ne lise jamais une vraie tâche (même clé API).
 */
export function isOwnEnvironmentTask(taskNo: string | null | undefined): boolean {
  const isTest = taskNo?.startsWith(TEST_PREFIX) ?? false;
  return isProductionDeploy() ? !isTest : isTest;
}