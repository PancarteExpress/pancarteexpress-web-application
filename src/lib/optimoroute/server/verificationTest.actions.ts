"use server";
 
import * as z from "zod";
import { ActionError, requireSuperAdminAction } from "@/lib/auth/actionGuard";
import { fetchCompletedTasks, type CompletedTasksResult } from "./completedTasks";
 
/*
 * TEMPORAIRE — page de test de la vérification IA (/admin/verification-test).
 * À retirer avec la page une fois le cron et ServiceVerification en place.
 */
 
export type VerificationTestPoll = Extract<CompletedTasksResult, { ok: true }>;
export type VerificationTestResult = { ok: true; poll: VerificationTestPoll } | { ok: false; error: string };
 
const afterTagSchema = z.string().max(500).nullable();
 
/** SuperAdmin : lit les tâches terminées depuis afterTag (null = depuis le début des routes en cours) */
export async function pollCompletedTasksTestAction(afterTag: string | null): Promise<VerificationTestResult> {
  try {
    await requireSuperAdminAction();
 
    const parsed = afterTagSchema.safeParse(afterTag);
    if (!parsed.success) throw new ActionError("Données invalides.");
 
    const result = await fetchCompletedTasks(parsed.data ?? undefined);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, poll: result };
  } catch (e) {
    // Même règle que toActionError, avec le type de résultat de cette action
    if (e instanceof ActionError) return { ok: false, error: e.message };
    throw e;
  }
}
 