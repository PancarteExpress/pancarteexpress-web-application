'use server';

// Emplacement : src/lib/users/server/contactInfo.actions.ts
import { auth } from '@/app/auth';
import { prisma } from '@/lib/prisma';
import { completeContactSchema } from '@/lib/auth/auth.schema';

export type ContactErrors = Partial<Record<'phoneNumber' | 'billingAddress' | 'root', string>>;
export type CompleteContactResult = { ok: true } | { ok: false; errors: ContactErrors };

/**
 * Complète le téléphone et l'adresse de facturation du compte connecté
 * (comptes importés du WordPress qui ne les avaient jamais saisis).
 * Messages d'erreur : clés i18n du namespace errors.validation (ou « generic »).
 */
export async function completeContactInfoAction(input: unknown): Promise<CompleteContactResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, errors: { root: 'generic' } };

  const parsed = completeContactSchema.safeParse(input);
  if (!parsed.success) {
    const errors: ContactErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === 'phoneNumber' || field === 'billingAddress') && !errors[field]) errors[field] = issue.message;
    }
    return { ok: false, errors };
  }

  try {
    const current = await prisma.user.findUnique({
      where: { id: userId },
      select: { phoneNumber: true, billingAddress: true },
    });
    if (!current) return { ok: false, errors: { root: 'generic' } };

    const { phoneNumber, billingAddress } = parsed.data;
    const errors: ContactErrors = {};
    if (!current.phoneNumber?.trim() && !phoneNumber) errors.phoneNumber = 'phoneRequired';
    if (!current.billingAddress?.trim() && !billingAddress) errors.billingAddress = 'billingAddressRequired';
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(phoneNumber && { phoneNumber }),
        ...(billingAddress && { billingAddress }),
      },
    });
    return { ok: true };
  } catch (err) {
    console.error('[contact-info] Enregistrement impossible', err);
    return { ok: false, errors: { root: 'generic' } };
  }
}