import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "../siteSettings.types";

export const SITE_SETTINGS_TAG = "site-settings";

/** Lecture mise en cache : vidée par revalidateTag(SITE_SETTINGS_TAG) à chaque changement. */
const getCachedSiteSettings = unstable_cache(
  async (): Promise<SiteSettings> => {
    const row = await prisma.siteSetting.findUnique({
      where: { id: 1 },
      select: { announcementVisible: true, announcementTextFr: true, announcementTextEn: true },
    });
    return row ?? DEFAULT_SITE_SETTINGS;
  },
  ["site-settings"],
  { tags: [SITE_SETTINGS_TAG] },
);

/** Pour les pages publiques : en cas d'erreur, valeurs par défaut plutôt qu'un site en panne. */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    return await getCachedSiteSettings();
  } catch (err) {
    console.error("[siteSettings] Lecture impossible, valeurs par défaut", err);
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function setAnnouncementVisible(visible: boolean): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { id: 1 },
    create: { id: 1, announcementVisible: visible },
    update: { announcementVisible: visible },
  });
}

export async function setAnnouncementText(fr: string, en: string): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { id: 1 },
    create: { id: 1, announcementTextFr: fr, announcementTextEn: en },
    update: { announcementTextFr: fr, announcementTextEn: en },
  });
}