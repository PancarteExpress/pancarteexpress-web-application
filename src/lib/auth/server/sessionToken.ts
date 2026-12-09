import "server-only";
import type { JWT } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

const ACTIVITY_REFRESH_MS = 24 * 60 * 60 * 1000;

/**
 * Remet le jeton à jour depuis la BD. Une panne passagère ne doit pas déconnecter
 * l'utilisateur : Auth.js effacerait le cookie si cette fonction levait une erreur.
 * @returns null si le compte n'existe plus (session invalidée)
 */
export async function refreshSessionToken(token: JWT, signedInUserId?: string): Promise<JWT | null> {
  if (signedInUserId) token.id = signedInUserId;
  if (!token.id) return token;

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: token.id },
      select: {
        email: true,
        username: true,
        locale: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        companyName: true,
        role: true,
        groupStatus: true,
        groupId: true,
        needsPickupInfo: true,
        lastActiveAt: true,
        billingAddress: true,
        group: { select: { name: true } },
      },
    });

    // Compte supprimé : la session est invalidée
    if (!dbUser) return null;

    // L'adresse de facturation ne va pas dans le jeton : elle sert seulement à calculer needsContactInfo
    const { group, lastActiveAt, billingAddress, ...profile } = dbUser;

    // Champs manquants (comptes importés du WordPress) : la fenêtre ContactInfoGate ne demande que ceux-là.
    // Jamais pour le superAdmin ; un compte Google en cours de complétion passe d'abord par /complete-profile.
    const missingContactFields: ("phoneNumber" | "billingAddress")[] =
      dbUser.role === "superAdmin" || dbUser.needsPickupInfo
        ? []
        : [
            ...(!dbUser.phoneNumber?.trim() ? (["phoneNumber"] as const) : []),
            ...(!billingAddress?.trim() ? (["billingAddress"] as const) : []),
          ];

    // Visite : repousse la suppression pour inactivité et annule un avertissement déjà envoyé.
    // Un échec ici ne doit jamais bloquer la session.
    if (Date.now() - lastActiveAt.getTime() > ACTIVITY_REFRESH_MS) {
      await prisma.user
        .update({
          where: { id: token.id },
          data: { lastActiveAt: new Date(), inactivityWarningSentAt: null },
        })
        .catch((error: unknown) => console.error("[auth:jwt] Mise à jour de l'activité impossible", error));
    }

    return { ...token, ...profile, groupName: group?.name ?? null, missingContactFields };
  } catch (error) {
    // Connexion en cours ou jeton sans rôle : rien de fiable à conserver
    if (signedInUserId || !token.role) throw error;

    console.error("[auth:jwt] Lecture du compte impossible, jeton existant conservé", error);
    return token;
  }
}