import * as z from "zod";

export type SiteSettings = {
  /** Bande d'annonce visible sous la barre du haut */
  announcementVisible: boolean;
  announcementTextFr: string;
  announcementTextEn: string;
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  announcementVisible: false,
  announcementTextFr: "",
  announcementTextEn: "",
};

export const ANNOUNCEMENT_MAX_LENGTH = 300;

export const announcementTextSchema = z.object({
  fr: z.string().trim().max(ANNOUNCEMENT_MAX_LENGTH),
  en: z.string().trim().max(ANNOUNCEMENT_MAX_LENGTH),
});

/** Texte à afficher dans la langue du visiteur ; l'anglais vide retombe sur le français. null = rien à afficher. */
export function getAnnouncementText(settings: SiteSettings, locale: string): string | null {
  if (!settings.announcementVisible) return null;
  const text = locale === "en" && settings.announcementTextEn ? settings.announcementTextEn : settings.announcementTextFr;
  return text.trim() || null;
}