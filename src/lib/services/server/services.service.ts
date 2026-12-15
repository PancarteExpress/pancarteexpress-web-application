import "server-only";
import type { Prisma, RequestType } from "@prisma/client";
import { CONFIRMED_ORDER_WHERE } from "@/lib/orders/constants";
import { prisma } from "@/lib/prisma";
import { formatServiceDelay } from "@/lib/orders/serviceDelay";
import { getDisplayName } from "@/shared/utils/displayName";

const adminAddressSelect = {
  id: true,
  addressNumber: true,
  kind: true,
  streetNumber: true,
  streetName: true,
  apartment: true,
  description: true,
  nearbyAddress: true,
  city: true,
  postalCode: true,
  delay: true,
  requestedDate: true,
  additionalInfo: true,
  attachments: { select: { id: true, fileName: true }, orderBy: { createdAt: "asc" } },
  services: { select: { id: true, type: true, status: true, details: true } },
} satisfies Prisma.ServiceAddressSelect;

const adminOrderSelect = {
  id: true,
  placedAsGuest: true,
  orderNumber: true,
  createdAt: true,
  firstName: true,
  lastName: true,
  email: true,
  companyName: true,
  billingAddress: true,
  billedToEmail: true,
  additionalInfo: true,
  user: { select: { firstName: true, lastName: true, email: true } },
  products: { select: { id: true, productName: true, quantity: true } },
  serviceRequests: {
    select: {
      requestType: true,
      addresses: { select: adminAddressSelect, orderBy: { addressNumber: "asc" } },
    },
  },
} satisfies Prisma.OrderSelect;

type AddressRow = Prisma.ServiceAddressGetPayload<{ select: typeof adminAddressSelect }>;

export type AdminOrderService = AddressRow["services"][number];

export interface AdminOrderAddress {
  id: string;
  addressNumber: number;
  kind: AddressRow["kind"];
  requestType: RequestType;
  /** Adresse déjà mise en forme */
  address: string;
  /** Terrain : description saisie par le client */
  description: string | null;
  /** Délai demandé, déjà mis en forme (ex. « Urgence 12 h ») */
  delay: string;
  /** Pièces jointes, ouvertes par /api/attachments/[id] */
  attachments: { id: string; fileName: string }[];
  additionalInfo: string | null;
  services: AdminOrderService[];
}

export interface AdminOrder {
  id: string;
  customerType: 'member' | 'guest' | 'deletedMember';
  orderNumber: number;
  orderedAt: Date;
  /** Compte (s'il existe encore) sinon le nom et le courriel saisis à la commande */
  name: string;
  email: string;
  companyName: string | null;
  billingAddress: string | null;
  billedToEmail: string | null;
  additionalInfo: string | null;
  products: { id: string; productName: string; quantity: number }[];
  addresses: AdminOrderAddress[];
}

function formatAddress(a: AddressRow): string {
  if (a.kind === "civicAddress") {
    const street = [a.streetNumber, a.streetName].filter(Boolean).join(" ");
    const apt = a.apartment ? `, app. ${a.apartment}` : "";
    const postal = a.postalCode ? ` ${a.postalCode}` : "";
    return `${street}${apt}, ${a.city}${postal}`;
  }
  const place = a.nearbyAddress ? `près de ${a.nearbyAddress}` : "Terrain";
  return `${a.city}, ${place}`;
}

/** Commandes confirmées qui contiennent au moins une demande de service, de la plus récente à la plus ancienne */
export async function listServicesForAdmin(): Promise<AdminOrder[]> {
  const orders = await prisma.order.findMany({
    where: { ...CONFIRMED_ORDER_WHERE, serviceRequests: { some: {} } },
    orderBy: { createdAt: "desc" },
    select: adminOrderSelect,
  });

  return orders.map((order) => {
    // Compte supprimé : nom et courriel de la commande
    const person = order.user ?? order;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      orderedAt: order.createdAt,
      name: getDisplayName(person),
      email: person.email,
      customerType: order.placedAsGuest ? 'guest' : order.user ? 'member' : 'deletedMember',
      companyName: order.companyName,
      billingAddress: order.billingAddress,
      billedToEmail: order.billedToEmail,
      additionalInfo: order.additionalInfo,
      products: order.products,
      addresses: order.serviceRequests.flatMap((request) =>
        request.addresses.map((a) => ({
          id: a.id,
          addressNumber: a.addressNumber,
          kind: a.kind,
          requestType: request.requestType,
          address: formatAddress(a),
          description: a.kind === "terrain" ? a.description : null,
          delay: formatServiceDelay(a.delay, a.requestedDate),
          attachments: a.attachments,
          additionalInfo: a.additionalInfo,
          services: a.services,
        })),
      ),
    };
  });
}