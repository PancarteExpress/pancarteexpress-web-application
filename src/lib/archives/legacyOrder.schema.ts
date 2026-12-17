import * as z from "zod";

/** Forme des colonnes JSON de LegacyOrder, telles qu'écrites par le script d'import (users_migration/migrate-orders.ts). */

export const legacyAddressSchema = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  company: z.string().nullable(),
  address1: z.string().nullable(),
  address2: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  postcode: z.string().nullable(),
  country: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
});

export const legacyItemSchema = z.object({
  name: z.string(),
  quantity: z.number(),
  totalCents: z.number().nullable(),
  taxCents: z.number().nullable(),
  details: z.array(z.object({ label: z.string(), value: z.string() })),
});

export const legacyFeeSchema = z.object({
  type: z.enum(["fee", "shipping", "coupon"]),
  name: z.string(),
  totalCents: z.number().nullable(),
});

export type LegacyAddress = z.infer<typeof legacyAddressSchema>;
export type LegacyItem = z.infer<typeof legacyItemSchema>;
export type LegacyFee = z.infer<typeof legacyFeeSchema>;

/** Statuts WooCommerce → clé de traduction (superAdmin.archives.statuses). */
export const LEGACY_STATUS_KEYS = {
  "wc-completed": "completed",
  "wc-cancelled": "cancelled",
  "wc-processing": "processing",
  "wc-on-hold": "onHold",
} as const;

export type LegacyOrderSummary = {
  id: string;
  orderNumber: string;
  /** ISO 8601 (UTC) */
  placedAt: string;
  status: string;
  wasMember: boolean;
  customerName: string | null;
  companyName: string | null;
  billingEmail: string | null;
  accountEmail: string | null;
  totalCents: number | null;
};

export type LegacyOrderDetail = LegacyOrderSummary & {
  taxCents: number | null;
  shippingCents: number | null;
  paymentMethod: string | null;
  customerNote: string | null;
  billing: LegacyAddress | null;
  shipping: LegacyAddress | null;
  items: LegacyItem[];
  fees: LegacyFee[];
};

export const legacySearchSchema = z.string().trim().min(2).max(100);
export const legacyOrderIdSchema = z.string().min(1).max(64);
export const legacyOffsetSchema = z.number().int().min(0).max(1_000_000);

/** Nombre maximal de commandes par envoi de PDF (pièce jointe d'environ 1 à 2 Mo). */
export const LEGACY_SEND_MAX = 100;

export const sendLegacyOrdersSchema = z.object({
  ids: z
    .array(legacyOrderIdSchema)
    .min(1)
    .max(LEGACY_SEND_MAX)
    .refine((ids) => new Set(ids).size === ids.length),
  email: z.email().max(254),
  locale: z.enum(["fr", "en"]),
  message: z.string().trim().max(2000).optional(),
});

export type SendLegacyOrdersInput = z.input<typeof sendLegacyOrdersSchema>;
