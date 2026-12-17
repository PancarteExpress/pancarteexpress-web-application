import "server-only";
import type { Prisma } from "@prisma/client";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import {
  legacyAddressSchema,
  legacyFeeSchema,
  legacyItemSchema,
  type LegacyOrderDetail,
  type LegacyOrderSummary,
} from "../legacyOrder.schema";

/** Nombre de commandes renvoyées par page de résultats. */
export const LEGACY_SEARCH_LIMIT = 50;

const summarySelect = {
  id: true,
  orderNumber: true,
  placedAt: true,
  status: true,
  wasMember: true,
  customerName: true,
  companyName: true,
  billingEmail: true,
  accountEmail: true,
  totalCents: true,
} satisfies Prisma.LegacyOrderSelect;

const detailSelect = {
  ...summarySelect,
  taxCents: true,
  shippingCents: true,
  paymentMethod: true,
  customerNote: true,
  billing: true,
  shipping: true,
  items: true,
  fees: true,
} satisfies Prisma.LegacyOrderSelect;

type SummaryRow = Prisma.LegacyOrderGetPayload<{ select: typeof summarySelect }>;
type DetailRow = Prisma.LegacyOrderGetPayload<{ select: typeof detailSelect }>;

const toSummary = (row: SummaryRow): LegacyOrderSummary => ({
  ...row,
  placedAt: row.placedAt.toISOString(),
});

function toDetail(row: DetailRow): LegacyOrderDetail {
  // Colonnes JSON : relues avec Zod ; une valeur illisible devient vide plutôt que de casser la page.
  const billing = legacyAddressSchema.safeParse(row.billing);
  const shipping = legacyAddressSchema.safeParse(row.shipping);
  const items = z.array(legacyItemSchema).safeParse(row.items);
  const fees = z.array(legacyFeeSchema).safeParse(row.fees);

  return {
    ...toSummary(row),
    taxCents: row.taxCents,
    shippingCents: row.shippingCents,
    paymentMethod: row.paymentMethod,
    customerNote: row.customerNote,
    billing: billing.success ? billing.data : null,
    shipping: shipping.success ? shipping.data : null,
    items: items.success ? items.data : [],
    fees: fees.success ? fees.data : [],
  };
}

/**
 * Recherche dans l'archive : n° de commande exact (avec ou sans « # »),
 * ou partie du courriel (facturation ou compte), du nom ou de l'entreprise.
 * Les plus récentes d'abord, par pages de LEGACY_SEARCH_LIMIT.
 */
export async function searchLegacyOrders(
  query: string,
  offset = 0,
): Promise<{ orders: LegacyOrderSummary[]; total: number }> {
  const text = query.trim();
  const number = text.replace(/^#/, "");

  const or: Prisma.LegacyOrderWhereInput[] = [
    { billingEmail: { contains: text, mode: "insensitive" } },
    { accountEmail: { contains: text, mode: "insensitive" } },
    { customerName: { contains: text, mode: "insensitive" } },
    { companyName: { contains: text, mode: "insensitive" } },
  ];
  if (/^\d+$/.test(number)) or.unshift({ orderNumber: number });

  const where: Prisma.LegacyOrderWhereInput = { OR: or };

  const [rows, total] = await Promise.all([
    prisma.legacyOrder.findMany({
      where,
      select: summarySelect,
      orderBy: [{ placedAt: "desc" }, { id: "asc" }], // ordre stable d'une page à l'autre
      take: LEGACY_SEARCH_LIMIT,
      skip: offset,
    }),
    prisma.legacyOrder.count({ where }),
  ]);

  return { orders: rows.map(toSummary), total };
}

/** Une commande complète ; null si elle n'existe pas. */
export async function getLegacyOrder(id: string): Promise<LegacyOrderDetail | null> {
  const row = await prisma.legacyOrder.findUnique({ where: { id }, select: detailSelect });
  return row ? toDetail(row) : null;
}

/** Plusieurs commandes complètes, les plus récentes d'abord (seulement celles qui existent). */
export async function getLegacyOrders(ids: string[]): Promise<LegacyOrderDetail[]> {
  const rows = await prisma.legacyOrder.findMany({
    where: { id: { in: ids } },
    select: detailSelect,
    orderBy: [{ placedAt: "desc" }, { id: "asc" }],
  });
  return rows.map(toDetail);
}
