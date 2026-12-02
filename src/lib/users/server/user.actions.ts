"use server";

import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { ActionError, requireSuperAdminAction, toActionError, type ActionResult } from "@/lib/auth/actionGuard";
import {
  getAccountType,
  isAccountType,
  type AccountType,
} from "@/lib/users/accountType";
import { notifyAccountTypeChanges, type AccountTypeChange } from "@/lib/users/server/accountType.emails";
import { deleteUserAccount, notifyDeletedAccount } from "./deleteUserAccount";

export async function deleteUserAction(
  userId: string,
  newAdminId?: string
): Promise<ActionResult> {
  try {
    const session = await requireSuperAdminAction();
    if (session.user.id === userId) {
      throw new ActionError("Vous ne pouvez pas supprimer votre propre compte.");
    }

    const deleted = await deleteUserAccount(userId, { newAdminId });

    // Seulement une fois la suppression validée ; après la réponse, un échec est journalisé
    after(() => notifyDeletedAccount(deleted));

    return { ok: true };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
      return { ok: false, error: "Cet utilisateur a des données liées (commandes, etc.)." };
    }
    return toActionError(e);
  }
}

export async function updateAccountTypeAction(
  userId: string,
  accountType: AccountType
): Promise<ActionResult> {
  try {
    await requireSuperAdminAction();
    // Une Server Action reçoit des données non fiables : on valide aussi à l'exécution
    if (!isAccountType(accountType)) throw new ActionError("Type de compte invalide.");

    const change = await prisma.$transaction(async (tx): Promise<AccountTypeChange | null> => {
      const target = await tx.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          firstName: true,
          locale: true,
          role: true,
          groupStatus: true,
          group: { select: { id: true, name: true, _count: { select: { users: true } } } },
        },
      });

      if (!target) throw new ActionError("Utilisateur introuvable.");
      if (target.role === "superAdmin") throw new ActionError("Impossible de modifier un superAdmin.");
      if (getAccountType(target.role, target.groupStatus) === accountType) return null;

      const ownedGroup = target.role === "groupAdmin" ? target.group : null;
      if (ownedGroup && ownedGroup._count.users > 1) {
        throw new ActionError("Ce groupe a encore des membres. Réassignez-les d'abord.");
      }

      if (accountType === "groupAdmin") {
        const group = await tx.group.create({ data: {}, select: { id: true } });
        await tx.user.update({
          where: { id: userId },
          data: { role: "groupAdmin", groupStatus: "JOINED", groupId: group.id, joinedAt: new Date() },
        });
      } else {
        await tx.user.update({
          where: { id: userId },
          data: {
            role: "user",
            groupStatus: accountType === "solo" ? "SOLO" : "PENDING",
            // Solo comme En attente : hors de toute équipe. Un membre passé En attente doit
            // pouvoir être ajouté de nouveau, et la recherche d'un admin exige groupId: null
            groupId: null,
            joinedAt: null,
          },
        });
      }

      // Supprimé après le détachement de l'utilisateur, à cause de la clé étrangère
      if (ownedGroup) await tx.group.delete({ where: { id: ownedGroup.id } });

      const { email, firstName, locale } = target;
      if (accountType === "groupAdmin") return { email, firstName, locale, to: "groupAdmin", groupName: null };
      // Équipe quittée : seulement s'il en faisait vraiment partie
      const leftGroupName = target.groupStatus === "JOINED" ? (target.group?.name ?? null) : undefined;
      return { email, firstName, locale, to: accountType, groupName: leftGroupName, groupDeleted: ownedGroup !== null };
    });

    if (change) after(() => notifyAccountTypeChanges([change]));
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}