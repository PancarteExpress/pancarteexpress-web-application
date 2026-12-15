import { randomInt } from "node:crypto";
import { Prisma, type TokenType, type VerificationToken } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors/appError";
import { hashPassword } from "@/lib/auth/server/password";
import { publicUserSelect } from "@/lib/users/publicUser";
import { emailKey, ipKey, isRateLimited, LIMITS } from '@/lib/rateLimit/server/rateLimit';

import {
  sendAccountCreatedEmails,
  sendEmailChangeCode,
  sendPasswordResetEmail,
  sendVerificationEmail,
  type EmailLocale,
} from "@/lib/auth/server/authEmails";

import type {
  RegisterInput,
  UpdateProfileInput,
  UpdatePasswordInput,
  ForgotPasswordInput,
  RequestEmailChangeInput,
  ConfirmEmailChangeInput,
} from "@/lib/auth/auth.schema";

import { PickupCreateData } from "./pickup";
import { verifyPassword } from "./legacyPassword";

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

/** `userId` : EMAIL_CHANGE seulement. Remplace aussi les codes précédents du même compte (autre adresse). */
async function issueCode(email: string, type: TokenType, userId?: string): Promise<string> {
  const code = randomInt(100000, 1000000).toString();

  await prisma.$transaction([
    prisma.verificationToken.deleteMany({
      where: userId ? { type, OR: [{ email }, { userId }] } : { email, type },
    }),
    prisma.verificationToken.create({
      data: { email, token: code, type, userId, expires: new Date(Date.now() + CODE_TTL_MS) },
    }),
  ]);

  return code;
}

/** Vérifie un code. Chaque tentative est comptée, y compris celles qui réussissent. */
async function assertValidCode(
  email: string,
  code: string,
  type: TokenType,
  userId?: string,
): Promise<VerificationToken> {
  const token = await prisma.verificationToken.findFirst({ where: { email, type, ...(userId && { userId }) } });
  if (!token || token.expires < new Date()) throw new AppError("invalidCode");

  // Incrément conditionnel atomique : des requêtes simultanées ne peuvent pas dépasser la limite
  const { count } = await prisma.verificationToken.updateMany({
    where: { id: token.id, attempts: { lt: MAX_CODE_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });

  if (count === 0) {
    await prisma.verificationToken.deleteMany({ where: { id: token.id } });
    // Anti-énumération : un code de reset n'existe que pour un compte réel ; « trop de tentatives »
    // révélerait donc l'existence du compte. Même réponse qu'un code faux ou expiré.
    throw new AppError(type === "PASSWORD_RESET" ? "invalidCode" : "tooManyAttempts");
  }

  if (token.token !== code) throw new AppError("invalidCode");

  return token;
}

export const authService = {
  async register(input: RegisterInput) {
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (existingUser) {
      throw new AppError("userExists");
    }

    // Limite les envois de code : protège la boîte d'une victime et notre réputation d'expéditeur
    if (await isRateLimited('register', [
      { key: emailKey(input.email), limit: LIMITS.codeEmail },
      { key: await ipKey(), limit: LIMITS.codeIp },
    ])) {
      throw new AppError('tooManyRequests');
    }

    const code = await issueCode(input.email, "EMAIL_VERIFICATION");
    try {
      await sendVerificationEmail(input.email, code, input.locale);
    } catch (err) {
      console.error("[register] envoi du code de vérification", err);
      throw new AppError("emailSendFailed");
    }

    return { success: true };
  },

  async updatePassword(userId: string, input: UpdatePasswordInput) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) throw new AppError("userNotFound");
    if (!user.password) throw new AppError("noPassword");

    const isPasswordValid = await verifyPassword(input.currentPassword, user.password);

    if (!isPasswordValid) {
      throw new AppError("currentPasswordIncorrect");
    }

    const hashedPassword = await hashPassword(input.newPassword);

    return await prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
      select: publicUserSelect,
    });
  },

  async verifyEmailAndCreateUser(
    email: string,
    code: string,
    firstName: string,
    lastName: string,
    password: string,
    phoneNumber: string,
    companyName: string | undefined,
    groupStatus: "SOLO" | "PENDING",
    locale: EmailLocale = "fr",
    pickup?: PickupCreateData,
    billingAddress?: string,
  ) {
    await assertValidCode(email, code, "EMAIL_VERIFICATION");

    const hashedPassword = await hashPassword(password);

    const [user] = await prisma.$transaction([
      prisma.user.create({
        data: {
          email,
          firstName,
          lastName,
          phoneNumber,
          companyName,
          billingAddress,
          password: hashedPassword,
          emailVerified: new Date(),
          groupStatus,
          locale,
          pickupInfo: pickup ? { create: pickup } : undefined,
        },
        select: publicUserSelect,
      }),
      prisma.verificationToken.deleteMany({
        where: { email, type: "EMAIL_VERIFICATION" },
      }),
    ]).catch((e: unknown) => {
      // Compte créé entre-temps (double envoi, inscription Google) : erreur métier, pas de détail Prisma
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError("userExists");
      throw e;
    });

    // Ne lève jamais : un échec du courriel de bienvenue est journalisé, le compte est déjà créé
    await sendAccountCreatedEmails({
      name: `${firstName} ${lastName}`,
      email: user.email,
      provider: "credentials",
      locale,
      groupStatus,
      phoneNumber,
      companyName,
      billingAddress,
      pickup,
    });

    return user;
  },

  async updateProfile(userId: string, input: UpdateProfileInput) {
    const current = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (!current) {
      throw new AppError("userNotFound");
    }

    // Changement de courriel bloqué : sans re-vérification, il permettait de préempter
    // l'adresse d'un tiers (puis la liaison Google lui ouvrait ce compte).
    // TODO: flux de changement de courriel avec code envoyé à la nouvelle adresse ;
    // emailVerified devra repasser à null jusqu'à la validation du code.
    if (input.email.trim().toLowerCase() !== current.email.toLowerCase()) {
      throw new AppError("emailChangeNotAllowed");
    }

    return await prisma.user.update({
      where: { id: userId },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        username: input.username === undefined ? undefined : input.username || null,
        locale: input.locale,
        phoneNumber: input.phoneNumber,
        companyName: input.companyName,
        // Absente : inchangée ; vide : retirée
        billingAddress: input.billingAddress === undefined ? undefined : input.billingAddress || null,
      },
      select: publicUserSelect,
    }).catch((e: unknown) => {
      // Seule contrainte unique modifiable ici : le nom d'utilisateur
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError("usernameTaken");
      throw e;
    });
  },

    /** Étape 1 du changement de courriel : envoie un code à la nouvelle adresse. */
  async requestEmailChange(userId: string, input: RequestEmailChangeInput) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, password: true, role: true, locale: true },
    });
    if (!user) throw new AppError("userNotFound");
    // Courriel fictif, récupération manuelle en base seulement
    if (user.role === "superAdmin") throw new AppError("emailChangeNotAllowed");
    if (input.newEmail === user.email.toLowerCase()) throw new AppError("sameEmail");

    // Avant la vérification du mot de passe : limite aussi les essais de mot de passe par ce chemin
    if (await isRateLimited("emailChange", [
      { key: `user:${userId}`, limit: LIMITS.codeEmail },
      { key: emailKey(input.newEmail), limit: LIMITS.codeEmail },
    ])) {
      throw new AppError("tooManyRequests");
    }

    // Ré-authentification : une session ouverte ne suffit pas pour changer l'identifiant du compte.
    // Compte Google sans mot de passe : protégé par l'avis envoyé à l'ancienne adresse.
    if (user.password) {
      const valid = !!input.currentPassword && (await verifyPassword(input.currentPassword, user.password));
      if (!valid) throw new AppError("currentPasswordIncorrect");
    }

    const taken = await prisma.user.findUnique({ where: { email: input.newEmail }, select: { id: true } });
    if (taken) throw new AppError("userExists");

    const code = await issueCode(input.newEmail, "EMAIL_CHANGE", userId);
    try {
      await sendEmailChangeCode(input.newEmail, code, user.locale);
    } catch (err) {
      console.error("[email-change] envoi du code", err);
      throw new AppError("emailSendFailed");
    }
  },

  /**
   * Étape 2 : valide le code et remplace le courriel.
   * Google retrouve le compte par courriel : la liaison est retirée (provider remis à null).
   * Compte sans mot de passe : il en faut un, sinon il ne pourrait plus se connecter.
   * Renvoie les données de l'avis à l'ancienne adresse ; l'appelant l'envoie dans after().
   */
  async confirmEmailChange(userId: string, input: ConfirmEmailChangeInput) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, password: true, provider: true, role: true, locale: true, firstName: true },
    });
    if (!user) throw new AppError("userNotFound");
    if (user.role === "superAdmin") throw new AppError("emailChangeNotAllowed");
    // Vérifié avant le code : ne consomme pas une des 5 tentatives
    if (!user.password && !input.password) throw new AppError("passwordRequired");

    await assertValidCode(input.newEmail, input.code, "EMAIL_CHANGE", userId);

    // Ignoré si le compte a déjà un mot de passe : le changer passe par update-password
    const hashedPassword = !user.password && input.password ? await hashPassword(input.password) : undefined;

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          email: input.newEmail,
          emailVerified: new Date(),
          provider: null,
          providerAccountId: null,
          ...(hashedPassword && { password: hashedPassword }),
        },
      }),
      prisma.verificationToken.deleteMany({ where: { userId, type: "EMAIL_CHANGE" } }),
    ]).catch((e: unknown) => {
      // Adresse prise entre la demande et la confirmation (inscription, autre changement)
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError("userExists");
      throw e;
    });

    return {
      oldEmail: user.email,
      newEmail: input.newEmail,
      firstName: user.firstName,
      googleUnlinked: user.provider !== null,
      locale: user.locale,
    };
  },

  /**
   * Anti-énumération : ne lève jamais. Compte inexistant, superAdmin, échec base ou SMTP :
   * l'appelant renvoie toujours la même réponse ; les échecs ne sont que journalisés.
   */
  async forgotPassword(input: ForgotPasswordInput): Promise<void> {
    try {
      // Limité en silence : même réponse qu'un envoi réussi (anti-énumération)
      if (await isRateLimited('forgotPassword', [
        { key: emailKey(input.email), limit: LIMITS.codeEmail },
        { key: await ipKey(), limit: LIMITS.codeIp },
      ])) {
        return;
      }
      
      const user = await prisma.user.findUnique({
        where: { email: input.email },
        select: { role: true },
      });

      // Sortie silencieuse : ne révèle ni l'existence du compte ni s'il s'agit du superAdmin
      if (!user || user.role === "superAdmin") return;

      const code = await issueCode(input.email, "PASSWORD_RESET");
      await sendPasswordResetEmail(input.email, code, input.locale);
    } catch (err) {
      console.error("[forgot-password]", err);
    }
  },

  async resetPassword(input: { email: string; code: string; password: string }) {
    await assertValidCode(input.email, input.code, "PASSWORD_RESET");

    // Défense en profondeur : refuse même si un ancien code existait
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { role: true },
    });
    if (!user || user.role === "superAdmin") throw new AppError("invalidCode");

    const hashedPassword = await hashPassword(input.password);

    await prisma.$transaction([
      prisma.user.update({
        where: { email: input.email },
        data: { password: hashedPassword },
      }),
      prisma.verificationToken.deleteMany({
        where: { email: input.email, type: "PASSWORD_RESET" },
      }),
    ]);
  },

  async verifyResetCode(email: string, code: string) {
    await assertValidCode(email, code, "PASSWORD_RESET");
    return true;
  },
};