import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutPayload } from "@/lib/orders/checkout.schema";

const prismaMock = vi.hoisted(() => ({
  order: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  user: { findUniqueOrThrow: vi.fn() },
}));
const afterMock = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("next/server", () => ({ after: afterMock }));
const stripeMock = vi.hoisted(() => ({
  paymentIntents: {
    create: vi.fn(),
    cancel: vi.fn(),
    retrieve: vi.fn(),
  },
}));
vi.mock("@/lib/stripe/server", () => ({ stripe: stripeMock }));
vi.mock("@/lib/orders/server/receipts.email", () => ({ sendReceipts: vi.fn() }));
vi.mock("@/lib/optimoroute/server/syncOrder", () => ({ syncOrderToOptimoRoute: vi.fn() }));
vi.mock("@/lib/users/server/serviceAccess.service", () => ({ getServiceAccess: vi.fn() }));
const getTranslationsMock = vi.hoisted(() => vi.fn());
vi.mock("next-intl/server", () => ({ getTranslations: getTranslationsMock }));

const { createOrder } = await import("./checkout.service");

import frProducts from "../../../../messages/fr/products.json";
import { getProductBySlug } from "@/lib/catalog/catalog";
import { getVariantById } from "@/lib/catalog/products";
import { ProductUnavailableError } from "./errors";

/** Faux traducteur : lit une clé à points (ex. « tige-ancrage-framd.optionValues.pack.6 ») dans le vrai fichier fr */
const frTranslator = (key: string): string => {
  const value = key.split(".").reduce<unknown>(
    (node, part) => (node as Record<string, unknown> | undefined)?.[part],
    frProducts,
  );
  if (typeof value !== "string") throw new Error(`Traduction manquante : ${key}`);
  return value;
};

/** Commande d'invité avec un seul produit (retrait à l'entrepôt) */
function productPayload(productId: string, variantId?: string, quantity = 2): CheckoutPayload {
  return {
    idempotencyKey: "key-2",
    locale: "fr",
    contact: { firstName: "Ana", lastName: "Test", email: "ana@example.com", phone: "5145551234" },
    fulfillment: { method: "PICKUP" },
    items: [{ kind: "product", productId, ...(variantId && { variantId }), quantity }],
  } as unknown as CheckoutPayload;
}

/** Lignes de produits passées à prisma.order.create */
const createdProductLines = () =>
  prismaMock.order.create.mock.calls[0][0].data.products.create as Array<Record<string, unknown>>;

/** Commande d'invité : une adresse avec un seul service du type donné, sans produit */
function guestPayload(serviceType: string): CheckoutPayload {
  return {
    idempotencyKey: "key-1",
    locale: "fr",
    contact: { firstName: "Ana", lastName: "Test", email: "ana@example.com" },
    items: [
      {
        kind: "serviceRequest",
        requestType: "residential",
        addresses: [
          {
            type: "address",
            streetNumber: "1717",
            streetName: "Rue Berri",
            city: "Montréal",
            postalCode: "H2L 4E9",
            schedule: { delay: "standard24h" },
            attachments: [],
            services: [{ type: serviceType, details: {} }],
          },
        ],
      },
    ],
  } as unknown as CheckoutPayload;
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.order.findUnique.mockResolvedValue(null);
  prismaMock.order.create.mockResolvedValue({ id: "o1", orderNumber: 1, total: 0 });
  getTranslationsMock.mockResolvedValue(frTranslator);
  stripeMock.paymentIntents.create.mockResolvedValue({ id: "pi_test", client_secret: "secret_test" });
  prismaMock.order.update.mockResolvedValue({});
});

describe("createOrder — services réservés aux membres", () => {
  it.each(["pickup", "delivery"])("refuse « %s » pour un invité, sans rien enregistrer", async (type) => {
    await expect(createOrder(guestPayload(type), null)).rejects.toThrow();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("accepte une installation pour un invité", async () => {
    await expect(createOrder(guestPayload("installation"), null)).resolves.toMatchObject({ mode: "submitted" });
    expect(prismaMock.order.create).toHaveBeenCalledOnce();
  });
});

describe("createOrder — produits à variantes", () => {
  const tige = getProductBySlug("tige-ancrage-framd")!;
  const pack6 = getVariantById(tige, "tige-ancrage-framd-6")!;

  it("enregistre le prix, la variante et le nom avec l'option", async () => {
    prismaMock.order.create.mockResolvedValue({ id: "o2", orderNumber: 2, total: 1 });

    await expect(createOrder(productPayload(tige.slug, pack6.id), null)).resolves.toMatchObject({ mode: "submitted" });

    // v1 : aucun paiement Stripe, commande confirmée tout de suite et courriels envoyés
    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
    expect(prismaMock.order.create.mock.calls[0][0].data.status).toBe("PENDING");
    expect(afterMock).toHaveBeenCalled();

    expect(createdProductLines()).toEqual([
      {
        productSlug: "tige-ancrage-framd",
        variantId: "tige-ancrage-framd-6",
        productName: `${frTranslator("tige-ancrage-framd.name")} (${frTranslator("tige-ancrage-framd.optionValues.pack.6")})`,
        unitPrice: pack6.price,
        quantity: 2,
      },
    ]);
  });

  it("prend le prix du catalogue, jamais celui du navigateur", async () => {
    prismaMock.order.create.mockResolvedValue({ id: "o3", orderNumber: 3, total: 1 });
    const payload = productPayload(tige.slug, pack6.id);
    // Un client modifié pourrait envoyer un prix : le serveur l'ignore
    (payload.items[0] as Record<string, unknown>).unitPrice = 1;

    await createOrder(payload, null);

    expect(createdProductLines()[0].unitPrice).toBe(pack6.price);
  });

  it("produit simple : variantId null et nom sans option", async () => {
    prismaMock.order.create.mockResolvedValue({ id: "o4", orderNumber: 4, total: 1 });
    const keyBox = getProductBySlug("boites-a-cles")!;

    await createOrder(productPayload(keyBox.slug, undefined, 1), null);

    expect(createdProductLines()).toEqual([
      {
        productSlug: "boites-a-cles",
        variantId: null,
        productName: frTranslator("boites-a-cles.name"),
        unitPrice: keyBox.price,
        quantity: 1,
      },
    ]);
  });

  it.each([
    ["produit à variantes sans variantId", "tige-ancrage-framd", undefined],
    ["variantId inconnu", "tige-ancrage-framd", "tige-ancrage-framd-999"],
    ["variante d'un autre produit", "tige-ancrage-framd", "poteau-potence-colonial-ancrage-white"],
    ["variantId pour un produit simple", "boites-a-cles", "tige-ancrage-framd-6"],
    ["produit inconnu", "nexiste-pas", undefined],
  ])("refuse : %s, sans rien enregistrer", async (_, productId, variantId) => {
    await expect(createOrder(productPayload(productId, variantId), null)).rejects.toBeInstanceOf(
      ProductUnavailableError,
    );
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled();
  });
});