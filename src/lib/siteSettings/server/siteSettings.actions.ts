"use server";

import { revalidateTag } from "next/cache";
import * as z from "zod";
import { ActionError, requireSuperAdminAction } from "@/lib/auth/actionGuard";
import { announcementTextSchema } from "../siteSettings.types";
import { SITE_SETTINGS_TAG, setAnnouncementText, setAnnouncementVisible } from "./siteSettings.service";

export type SetAnnouncementVisibleResult = { ok: true; visible: boolean } | { ok: false; error: string };
export type SetAnnouncementTextResult = { ok: true; fr: string; en: string } | { ok: false; error: string };

/** SuperAdmin : affiche ou masque la bande d'annonce pour tous les visiteurs. */
export async function setAnnouncementVisibleAction(visible: boolean): Promise<SetAnnouncementVisibleResult> {
  try {
    await requireSuperAdminAction();

    const parsed = z.boolean().safeParse(visible);
    if (!parsed.success) throw new ActionError("Données invalides.");

    await setAnnouncementVisible(parsed.data);
    revalidateTag(SITE_SETTINGS_TAG);

    return { ok: true, visible: parsed.data };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message };
    throw e;
  }
}

/** SuperAdmin : texte de la bande d'annonce (français obligatoire pour l'afficher, anglais facultatif). */
export async function setAnnouncementTextAction(input: { fr: string; en: string }): Promise<SetAnnouncementTextResult> {
  try {
    await requireSuperAdminAction();

    const parsed = announcementTextSchema.safeParse(input);
    if (!parsed.success) throw new ActionError("Le texte est trop long (300 caractères au plus).");

    const { fr, en } = parsed.data;
    await setAnnouncementText(fr, en);
    revalidateTag(SITE_SETTINGS_TAG);

    return { ok: true, fr, en };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message };
    throw e;
  }
}