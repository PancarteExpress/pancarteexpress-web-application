import 'server-only';
import { prisma } from '@/lib/prisma';
import { ActionError } from '@/lib/auth/actionGuard';
import { CONFIRMED_ORDER_WHERE } from '@/lib/orders/constants';
import { sendAccountDeletedEmail } from '@/lib/users/server/accountDeleted.email';
import { notifyAccountTypeChanges, type AccountTypeChange } from '@/lib/users/server/accountType.emails';

export interface DeletedAccount {
  id: string;
  email: string;
  firstName: string | null;
  locale: AccountTypeChange['locale'];
  /** Membre promu à la place du groupAdmin supprimé */
  promotedAdmin: AccountTypeChange | null;
}

interface DeleteOptions {
  /** Successeur d'un groupAdmin qui a encore des membres */
  newAdminId?: string;
  /** Suppression pour inactivité : refusée si le compte a été actif depuis cette date */
  inactiveBefore?: Date;
}

/**
 * Supprime un compte avec les règles de la zone superAdmin. Les commandes sont conservées
 * (clés en SET NULL). Lève une ActionError, avec un message en français, si le compte ne peut
 * pas être supprimé.
 */
export async function deleteUserAccount(
  userId: string,
  { newAdminId, inactiveBefore }: DeleteOptions = {},
): Promise<DeletedAccount> {
  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        groupId: true,
        email: true,
        firstName: true,
        locale: true,
        lastActiveAt: true,
        group: { select: { name: true } },
      },
    });
    if (!target) throw new ActionError('Utilisateur introuvable.');
    if (target.role === 'superAdmin') throw new ActionError('Impossible de supprimer un superAdmin.');
    if (inactiveBefore && target.lastActiveAt >= inactiveBefore) {
      throw new ActionError('Compte redevenu actif.');
    }

    // Services encore en cours dont il est le client ou le payeur : on attend qu'ils soient terminés
    const openServices = await tx.service.count({
      where: {
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
        serviceAddress: {
          serviceRequest: {
            order: { ...CONFIRMED_ORDER_WHERE, OR: [{ userId }, { billedToId: userId }] },
          },
        },
      },
    });
    if (openServices > 0) {
      throw new ActionError(
        `Ce compte a ${openServices} service(s) en cours (à planifier ou planifiés). Attendez qu'ils soient terminés ou annulés avant de le supprimer.`,
      );
    }

    let emptyGroupId: string | null = null;
    let promotedAdmin: AccountTypeChange | null = null;

    if (target.role === 'groupAdmin' && target.groupId) {
      const otherMembers = await tx.user.count({
        where: { groupId: target.groupId, id: { not: userId } },
      });

      if (otherMembers > 0) {
        if (!newAdminId) {
          throw new ActionError(
            inactiveBefore
              ? `Administrateur d'une équipe de ${otherMembers} membre(s) : choisir un successeur dans /admin.`
              : 'Sélectionnez un nouvel administrateur pour ce groupe.',
          );
        }
        // Le filtre valide en une requête que le successeur est bien membre de ce groupe
        const promoted = await tx.user.updateMany({
          where: { id: newAdminId, groupId: target.groupId, role: 'user' },
          data: { role: 'groupAdmin', groupStatus: 'JOINED' },
        });
        if (promoted.count === 0) {
          throw new ActionError('Le nouvel administrateur doit être membre de ce groupe.');
        }
        const successor = await tx.user.findUnique({
          where: { id: newAdminId },
          select: { email: true, firstName: true, locale: true },
        });
        if (successor) promotedAdmin = { ...successor, to: 'groupAdmin', groupName: target.group?.name ?? null };
      } else {
        emptyGroupId = target.groupId;
      }
    }

    await tx.user.delete({ where: { id: userId } });
    if (emptyGroupId) await tx.group.delete({ where: { id: emptyGroupId } });
    return { id: userId, email: target.email, firstName: target.firstName, locale: target.locale, promotedAdmin };
  });
}

/** Courriel d'au revoir et, s'il y a lieu, courriel au membre promu. Ne lève jamais. */
export async function notifyDeletedAccount(deleted: DeletedAccount): Promise<void> {
  try {
    await sendAccountDeletedEmail(deleted.email, deleted.firstName, deleted.locale);
  } catch (err) {
    console.error("[delete-user] Échec du courriel d'au revoir :", deleted.id, err);
  }
  if (deleted.promotedAdmin) await notifyAccountTypeChanges([deleted.promotedAdmin]);
}