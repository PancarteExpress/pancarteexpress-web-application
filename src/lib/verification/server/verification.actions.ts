"use server";

import * as z from "zod";
import { ActionError, requireSuperAdminAction } from "@/lib/auth/actionGuard";
import { getOptimoCompletionDetails, MAX_COMPLETION_ORDERS } from "@/lib/optimoroute/server/client";
import {
  listVerificationsForAdmin,
  markVerificationReviewed,
  VERIFICATION_LIST_FILTERS,
  type AdminVerification,
  type MarkReviewedResult,
  type VerificationListFilter,
} from "./verification.service";
import { analyzeVerification, type AnalysisResult } from "./analyzeVerification";
import { VERIFICATION_SEARCH_MAX } from "../searchLimits";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export type VerificationPhoto = { url: string; type: string | null };

const listFilterSchema = z.enum(VERIFICATION_LIST_FILTERS);
const searchSchema = z.string().trim().max(VERIFICATION_SEARCH_MAX);

/** SuperAdmin : tâches terminées, à confirmer ou confirmées, filtrées par numéro (relu toutes les 30 s par la vue) */
export async function listVerificationsAction(
  filter: VerificationListFilter = "toConfirm",
  search = "",
): Promise<Result<{ verifications: AdminVerification[] }>> {
  try {
    await requireSuperAdminAction();

    const parsedFilter = listFilterSchema.safeParse(filter);
    const parsedSearch = searchSchema.safeParse(search);
    if (!parsedFilter.success || !parsedSearch.success) throw new ActionError("Données invalides.");

    return { ok: true, verifications: await listVerificationsForAdmin(parsedFilter.data, parsedSearch.data) };
  } catch (e) {
    return toError(e);
  }
}

const optimoIdsSchema = z.array(z.string().min(1).max(64)).min(1).max(MAX_COMPLETION_ORDERS);

/**
 * SuperAdmin : liens de photos frais pour ces tâches, redemandés à OptimoRoute.
 * Liens CloudFront signés, valables environ 7 jours : jamais stockés en base.
 * Une tâche en erreur (ex. supprimée dans OptimoRoute) est simplement absente du résultat.
 */
export async function getVerificationPhotosAction(
  optimoIds: string[],
): Promise<Result<{ photos: Record<string, VerificationPhoto[]> }>> {
  try {
    await requireSuperAdminAction();

    const parsed = optimoIdsSchema.safeParse(optimoIds);
    if (!parsed.success) throw new ActionError("Données invalides.");

    const result = await getOptimoCompletionDetails([...new Set(parsed.data)].map((id) => ({ id })));
    if (!result.ok) return { ok: false, error: result.error };

    const photos: Record<string, VerificationPhoto[]> = {};
    for (const order of result.orders) {
      if (!order.id || !order.success) continue;
      photos[order.id] = (order.data?.form?.images ?? []).map((img) => ({ url: img.url, type: img.type ?? null }));
    }
    return { ok: true, photos };
  } catch (e) {
    return toError(e);
  }
}

const verificationIdSchema = z.string().min(1).max(64);

/** SuperAdmin : lance l'analyse IA d'une tâche à la demande (bouton « Analyser » ; étape A, avant le cron) */
export async function analyzeVerificationAction(id: string): Promise<AnalysisResult> {
  try {
    await requireSuperAdminAction();

    const parsed = verificationIdSchema.safeParse(id);
    if (!parsed.success) throw new ActionError("Données invalides.");

    return await analyzeVerification(parsed.data);
  } catch (e) {
    return toError(e);
  }
}

const reviewErrors: Record<Exclude<MarkReviewedResult, "ok">, string> = {
  notFound: "Tâche introuvable.",
  notAnalyzed: "L'IA n'a pas encore répondu pour cette tâche.",
  alreadyReviewed: "Cette tâche est déjà confirmée.",
  changed: "L'analyse vient de changer : vérifie la nouvelle réponse avant de confirmer.",
};

/** SuperAdmin : confirme la réponse de l'IA (bouton « Confirmer ») ; l'annulation se fera dans une autre vue */
export async function confirmVerificationAction(id: string): Promise<Result<object>> {
  try {
    await requireSuperAdminAction();

    const parsed = verificationIdSchema.safeParse(id);
    if (!parsed.success) throw new ActionError("Données invalides.");

    const result = await markVerificationReviewed(parsed.data);
    return result === "ok" ? { ok: true } : { ok: false, error: reviewErrors[result] };
  } catch (e) {
    return toError(e);
  }
}

// Même règle que toActionError, avec le type de résultat de ces actions
function toError(e: unknown): { ok: false; error: string } {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  throw e;
}