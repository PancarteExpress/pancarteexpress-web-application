"use server";

import { ActionError, requireSuperAdminAction } from "@/lib/auth/actionGuard";
import {
  legacyOffsetSchema,
  legacyOrderIdSchema,
  legacySearchSchema,
  sendLegacyOrdersSchema,
  type LegacyOrderDetail,
  type LegacyOrderSummary,
  type SendLegacyOrdersInput,
} from "../legacyOrder.schema";
import { getLegacyOrder, getLegacyOrders, markLegacyOrdersSent, searchLegacyOrders } from "./legacyOrders.service";
import { sendLegacyOrdersEmail } from "./legacyOrders.email";

export type SearchLegacyOrdersResult =
  | { ok: true; orders: LegacyOrderSummary[]; total: number }
  | { ok: false; error: string };

export type GetLegacyOrderResult = { ok: true; order: LegacyOrderDetail } | { ok: false; error: string };

export type SendLegacyOrdersResult = { ok: true; count: number; sentAt: string } | { ok: false; error: string };

/** Même règle que toActionError : seules les ActionError sont montrées à l'écran. */
function actionFailure(e: unknown): { ok: false; error: string } {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  throw e;
}

/** SuperAdmin : recherche dans l'archive de l'ancien site, par pages de 50. */
export async function searchLegacyOrdersAction(query: string, offset = 0): Promise<SearchLegacyOrdersResult> {
  try {
    await requireSuperAdminAction();

    // Une Server Action reçoit des données non fiables
    const parsed = legacySearchSchema.safeParse(query);
    const parsedOffset = legacyOffsetSchema.safeParse(offset);
    if (!parsed.success) throw new ActionError("Entre au moins 2 caractères.");
    if (!parsedOffset.success) throw new ActionError("Données invalides.");

    const { orders, total } = await searchLegacyOrders(parsed.data, parsedOffset.data);
    return { ok: true, orders, total };
  } catch (e) {
    return actionFailure(e);
  }
}

/** SuperAdmin : détail d'une commande archivée. */
export async function getLegacyOrderAction(id: string): Promise<GetLegacyOrderResult> {
  try {
    await requireSuperAdminAction();

    const parsed = legacyOrderIdSchema.safeParse(id);
    if (!parsed.success) throw new ActionError("Données invalides.");

    const order = await getLegacyOrder(parsed.data);
    if (!order) throw new ActionError("Commande introuvable.");

    return { ok: true, order };
  } catch (e) {
    return actionFailure(e);
  }
}

/** SuperAdmin : envoie les commandes choisies, en un PDF, à l'adresse saisie. */
export async function sendLegacyOrdersAction(input: SendLegacyOrdersInput): Promise<SendLegacyOrdersResult> {
  try {
    const session = await requireSuperAdminAction();

    const parsed = sendLegacyOrdersSchema.safeParse(input);
    if (!parsed.success) throw new ActionError("Vérifie l'adresse courriel et la sélection (100 commandes au plus).");
    const { ids, email, locale, message } = parsed.data;

    const orders = await getLegacyOrders(ids);
    if (orders.length !== ids.length) throw new ActionError("Certaines commandes sont introuvables. Refais la sélection.");

    try {
      await sendLegacyOrdersEmail({ to: email, orders, locale, message: message || null });
    } catch (err) {
      console.error("[archives] Envoi du PDF échoué", err);
      throw new ActionError("Le courriel n'a pas pu être envoyé. Réessaie dans un instant.");
    }

    // « Archive envoyée » : le courriel est déjà parti, un échec ici ne doit pas faire croire à un envoi raté
    let sentAt = new Date();
    try {
      sentAt = await markLegacyOrdersSent(ids, email);
    } catch (err) {
      console.error("[archives] Marquage « archive envoyée » échoué", err);
    }

    // Trace minimale (sans données de clients) : qui a envoyé quoi, à quelle adresse
    console.info(`[archives] ${orders.length} commande(s) envoyée(s) à ${email} par ${session.user?.email ?? "superAdmin"}`);

    return { ok: true, count: orders.length, sentAt: sentAt.toISOString() };
  } catch (e) {
    return actionFailure(e);
  }
}
