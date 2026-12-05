import 'server-only';
import { prisma } from '@/lib/prisma';
import { ActionError } from '@/lib/auth/actionGuard';
import { deleteUserAccount, notifyDeletedAccount } from '@/lib/users/server/deleteUserAccount';
import {
  sendInactiveAccountsSummary,
  sendInactivityWarningEmail,
  type InactiveAccountsSummary,
} from '@/lib/users/server/inactivity.emails';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Inactivité après laquelle le compte est supprimé */
export const INACTIVITY_DELETE_DAYS = 365;
/** Délai minimal entre l'avertissement et la suppression */
export const INACTIVITY_NOTICE_DAYS = 30;
/** Comptes traités par passage : reste sous la limite de durée d'une fonction Vercel */
const BATCH_SIZE = 50;

const ELIGIBLE_ROLES = ['user', 'groupAdmin'] as const;

/** Adresse refusée définitivement (mal formée, rejetée) : réessayer chaque jour ne changerait rien */
function isPermanentEmailFailure(err: unknown): boolean {
  const e = err as { responseCode?: number; code?: string } | null;
  return (typeof e?.responseCode === 'number' && e.responseCode >= 500) || e?.code === 'EENVELOPE';
}

/**
 * Tâche du cron : avertit les comptes inactifs depuis 335 jours, puis supprime ceux inactifs
 * depuis 365 jours et prévenus depuis au moins 30 jours. Un compte qui ne peut pas être supprimé
 * (services en cours, équipe avec des membres) est ignoré et listé dans le résumé interne.
 */
export async function processInactiveAccounts(now = new Date()) {
  const warnBefore = new Date(now.getTime() - (INACTIVITY_DELETE_DAYS - INACTIVITY_NOTICE_DAYS) * DAY_MS);
  const deleteBefore = new Date(now.getTime() - INACTIVITY_DELETE_DAYS * DAY_MS);
  const warnedBefore = new Date(now.getTime() - INACTIVITY_NOTICE_DAYS * DAY_MS);
  const summary: InactiveAccountsSummary = { warned: [], deleted: [], skipped: [] };

  // 1. Avertissements
  const toWarn = await prisma.user.findMany({
    where: { role: { in: [...ELIGIBLE_ROLES] }, lastActiveAt: { lt: warnBefore }, inactivityWarningSentAt: null },
    select: { id: true, email: true, firstName: true, locale: true, lastActiveAt: true },
    orderBy: { lastActiveAt: 'asc' },
    take: BATCH_SIZE,
  });

  for (const user of toWarn) {
    // Jamais moins de 30 jours après l'avertissement, même si le cron a pris du retard
    const deletionDate = new Date(Math.max(
      user.lastActiveAt.getTime() + INACTIVITY_DELETE_DAYS * DAY_MS,
      now.getTime() + INACTIVITY_NOTICE_DAYS * DAY_MS,
    ));
    let unreachable = false;
    try {
      await sendInactivityWarningEmail({ ...user, deletionDate });
    } catch (err) {
      if (!isPermanentEmailFailure(err)) {
        console.error("[inactive-accounts] Échec du courriel d'avertissement (réessayé demain) :", user.id, err);
        continue;
      }
      // Adresse invalide : le compte ne peut pas être prévenu ; on compte le délai de 30 jours quand même
      console.warn("[inactive-accounts] Adresse refusée, avertissement impossible :", user.id);
      unreachable = true;
    }
    // Condition : une visite entre la lecture et ici a déjà remis le compte à zéro
    await prisma.user.updateMany({
      where: { id: user.id, inactivityWarningSentAt: null },
      data: { inactivityWarningSentAt: now },
    });
    summary.warned.push(unreachable ? `${user.email} (adresse invalide, non prévenu)` : user.email);
  }

  // 2. Suppressions
  const toDelete = await prisma.user.findMany({
    where: {
      role: { in: [...ELIGIBLE_ROLES] },
      lastActiveAt: { lt: deleteBefore },
      inactivityWarningSentAt: { lt: warnedBefore },
    },
    select: { id: true, email: true },
    orderBy: { lastActiveAt: 'asc' },
    take: BATCH_SIZE,
  });

  for (const user of toDelete) {
    try {
      const deleted = await deleteUserAccount(user.id, { inactiveBefore: deleteBefore });
      await notifyDeletedAccount(deleted);
      summary.deleted.push(user.email);
    } catch (err) {
      if (!(err instanceof ActionError)) console.error('[inactive-accounts] Échec de la suppression :', user.id, err);
      summary.skipped.push({
        email: user.email,
        reason: err instanceof ActionError ? err.message : 'Erreur technique (voir les logs).',
      });
    }
  }

  if (summary.warned.length || summary.deleted.length || summary.skipped.length) {
    await sendInactiveAccountsSummary(summary);
  }

  return {
    inactiveWarned: summary.warned.length,
    inactiveDeleted: summary.deleted.length,
    inactiveSkipped: summary.skipped.length,
  };
}