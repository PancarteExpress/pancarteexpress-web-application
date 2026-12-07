import 'server-only';
import { resolveBilledToId } from '../billing';
import { getTranslations } from 'next-intl/server';
import { getProductBySlug } from '@/lib/catalog/catalog';
import { Prisma, type OrderStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { stripe } from '@/lib/stripe/server';
import { calculateTotals } from '@/lib/pricing/calculateTotals';
import type { CheckoutItemPayload, CheckoutPayload, CheckoutResponse } from '@/lib/orders/checkout.schema';
import { CheckoutConflictError, PaymentProviderError, ProductUnavailableError, ServiceBlockedError } from './errors';
import { getServiceAccess } from '@/lib/users/server/serviceAccess.service';
import { getUnitPrice, getVariantById } from '@/lib/catalog/products';

import { after } from 'next/server';
import { sendReceipts } from '@/lib/orders/server/receipts.email';
import { syncOrderToOptimoRoute } from '@/lib/optimoroute/server/syncOrder';
import { AppError } from '@/lib/errors/appError';
import { CARD_PAYMENTS_ENABLED } from '../constants';

const MEMBERS_ONLY_SERVICES: ReadonlySet<string> = new Set(['pickup', 'delivery']);

export interface CheckoutUser {
  id: string;
  email: string;
}

type ProductItem = Extract<CheckoutItemPayload, { kind: 'product' }>;
type ServiceRequestItem = Extract<CheckoutItemPayload, { kind: 'serviceRequest' }>;

const existingOrderSelect = {
  id: true,
  orderNumber: true,
  status: true,
  total: true,
  userId: true,
  paymentIntentId: true,
} satisfies Prisma.OrderSelect;

type ExistingOrder = Prisma.OrderGetPayload<{ select: typeof existingOrderSelect }>;

/* ── Point d'entrée ───────────────────────────────────────────── */

export async function createOrder(payload: CheckoutPayload, user: CheckoutUser | null): Promise<CheckoutResponse> {
  const existing = await prisma.order.findUnique({
    where: { idempotencyKey: payload.idempotencyKey },
    select: existingOrderSelect,
  });
  if (existing) return replay(existing);

  const productItems = payload.items.filter((i): i is ProductItem => i.kind === 'product');
  const serviceItems = payload.items.filter((i): i is ServiceRequestItem => i.kind === 'serviceRequest');

  // Blocage par le superAdmin : plus de demandes de service (les produits restent permis)
  if (user && serviceItems.length > 0) {
    const access = await getServiceAccess(user.id);
    if (access.status === 'blocked') throw new ServiceBlockedError();
  }

  // Livraison et ramassage : réservés aux membres (le formulaire les cache aux invités, le serveur les refuse)
  if (!user && serviceItems.some((item) =>
    item.addresses.some((a) => a.services.some((s) => MEMBERS_ONLY_SERVICES.has(s.type))),
  )) {
    throw new AppError('membersOnlyService');
  }

  const orderLines = await buildProductLines(productItems);
  const totals = calculateTotals(orderLines);

  const shipping = payload.fulfillment?.method === 'DELIVERY' ? payload.fulfillment.shippingAddress : null;

  // v1 : aucune commande ne passe par Stripe ; elle est confirmée tout de suite et facturée à la main
  const requiresPayment = CARD_PAYMENTS_ENABLED && totals.total > 0;

  const status: OrderStatus = requiresPayment ? 'AWAITING_PAYMENT' : 'PENDING';

  // Connecté : téléphone du compte + payeur des services ; invité : téléphone du formulaire
  const account = user ? await getCheckoutAccount(user.id) : null;
  const phone = account ? account.phone : payload.contact.phone ?? null;

  let order: { id: string; orderNumber: number; total: number };
  try {
    // Écriture imbriquée : Prisma l'exécute dans une seule transaction
    order = await prisma.order.create({
      data: {
        idempotencyKey: payload.idempotencyKey,
        status,
        locale: payload.locale,
        // Les produits commencent en préparation ; null s'il n'y en a pas
        productsStatus: orderLines.length > 0 ? 'PREPARING' : null,
        userId: user?.id ?? null,
        placedAsGuest: !user,
        billedToId: account?.billedToId ?? null,
        billedToEmail: account?.billedToEmail ?? null,
        firstName: payload.contact.firstName,
        lastName: payload.contact.lastName,
        // Connecté : le courriel du compte fait foi, pas celui du formulaire
        email: user?.email ?? payload.contact.email,
        phone, // NOUVEAU
        // Facturation figée à la commande : invité → formulaire ; membre → compte du payeur (admin si facturé à l'équipe)
        companyName: account ? account.companyName : payload.contact.companyName || null,
        billingAddress: account ? account.billingAddress : payload.contact.billingAddress || null,
        additionalInfo: payload.contact.additionalInfo || null,
        deliveryMode: payload.fulfillment?.method ?? null,
        deliveryStreet: shipping?.street ?? null,
        deliveryCity: shipping?.city ?? null,
        deliveryPostalCode: shipping?.postalCode ?? null,
        deliveryProvince: shipping?.province ?? null,
        subtotal: totals.subtotal,
        tps: totals.tps,
        tvq: totals.tvq,
        total: totals.total,
        paidAt: null,
        products: { create: orderLines },
        serviceRequests: { create: serviceItems.map(toServiceRequestCreate) },
      },
      select: { id: true, orderNumber: true, total: true },
    });
  } catch (error) {
    // Deux requêtes simultanées avec la même clé : la seconde rejoue la première
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const winner = await prisma.order.findUnique({
        where: { idempotencyKey: payload.idempotencyKey },
        select: existingOrderSelect,
      });
      if (winner) return replay(winner);
    }
    throw error;
  }

  // Commande définitive dès maintenant (v1 : toutes les commandes ; v2 : services seulement)
  if (!requiresPayment) {
    // Commande définitive dès maintenant (connecté ou services seulement)
    const orderId = order.id;
    after(() => sendReceipts(orderId));
    if (serviceItems.length > 0) after(() => syncOrderToOptimoRoute(orderId));
    return { mode: 'submitted', orderNumber: order.orderNumber, total: order.total };
  }

  return attachPaymentIntent(order, user?.email ?? payload.contact.email);
}

/* ── Produits ─────────────────────────────────────────────────── */

async function buildProductLines(items: ProductItem[]) {
  if (items.length === 0) return [];

  // Absent du catalogue, désactivé, ou variante invalide (manquante, inconnue, ou donnée pour un produit simple)
  const missing = items
    .filter((i) => {
      const product = getProductBySlug(i.productId);
      return !product || getUnitPrice(product, i.variantId) === undefined;
    })
    .map((i) => i.productId);
  if (missing.length > 0) throw new ProductUnavailableError(missing);

  // Nom figé en français, quelle que soit la langue du client : plus simple pour le SuperAdmin
  const t = await getTranslations({ locale: 'fr', namespace: 'products' });

  return items.flatMap((item) => {
    const product = getProductBySlug(item.productId);
    const unitPrice = product ? getUnitPrice(product, item.variantId) : undefined;
    if (!product || unitPrice === undefined) return [];

    const variant = item.variantId ? getVariantById(product, item.variantId) : undefined;
    const optionLabel = variant
      ? (product.options ?? [])
          .map((o) => t(`${product.slug}.optionValues.${o.key}.${variant.selection[o.key]}`))
          .join(', ')
      : null;
    const name = t(`${product.slug}.name`);

    return [
      {
        productSlug: product.slug,
        variantId: variant?.id ?? null,
        // L'option fait partie du nom figé : visible dans /admin et les courriels sans autre changement
        productName: optionLabel ? `${name} (${optionLabel})` : name,
        unitPrice,
        quantity: item.quantity,
      },
    ];
  });
}

/* ── Services ─────────────────────────────────────────────────── */

const toServiceRequestCreate = (item: ServiceRequestItem): Prisma.ServiceRequestCreateWithoutOrderInput => ({
  requestType: item.requestType,
  addresses: {
    create: item.addresses.map((address) => ({
      // MODIFIÉ : le client utilise encore 'address' ; la BD utilise 'civicAddress'
      kind: address.type === 'address' ? 'civicAddress' : 'terrain',
      city: address.city,
      // Délai de l'adresse ; grand format : aucun. Minuit UTC : une colonne @db.Date ne garde que la date
      delay: address.schedule?.delay ?? null,
      requestedDate:
        address.schedule?.delay === 'specificDate' && address.schedule.date
          ? new Date(`${address.schedule.date}T00:00:00Z`)
          : null,
      ...(address.type === 'address'
        ? {
            streetNumber: address.streetNumber,
            streetName: address.streetName,
            apartment: address.apartment ?? null,
            postalCode: address.postalCode,
          }
        : {
            description: address.description,
            nearbyAddress: address.nearbyAddress ?? null,
          }),
      // Pièces jointes déjà dans le stockage privé : on enregistre leur fiche
      ...(address.attachments.length > 0
        ? {
            attachments: {
              create: address.attachments.map((a) => ({
                pathname: a.pathname,
                fileName: a.fileName,
                contentType: a.contentType,
                size: a.size,
              })),
            },
          }
        : {}),
      services: {
        create: address.services.map((service) => ({
          type: service.type,
          // MODIFIÉ : unitPrice retiré ; status vaut TO_SCHEDULE par défaut (schéma)
          // Issu d'un JSON parsé et validé par Zod : forcément sérialisable
          details: service.details as Prisma.InputJsonValue,
        })),
      },
    })),
  },
});

/* ── Stripe (invité) ──────────────────────────────────────────── */

async function attachPaymentIntent(
  order: { id: string; orderNumber: number; total: number },
  email: string,
): Promise<CheckoutResponse> {
  let intentId: string | null = null;

  try {
    const intent = await stripe.paymentIntents.create(
      {
        amount: order.total,
        currency: 'cad',
        payment_method_types: ['card'],
        receipt_email: email,
        metadata: { orderId: order.id, orderNumber: String(order.orderNumber) },
      },
      // Une clé par commande : une commande recréée obtient un nouveau paiement, sans conflit
      { idempotencyKey: `order-${order.id}` },
    );
    intentId = intent.id;

    if (!intent.client_secret) throw new Error('client_secret absent');

    await prisma.order.update({ where: { id: order.id }, data: { paymentIntentId: intent.id } });

    return { mode: 'payment', orderNumber: order.orderNumber, clientSecret: intent.client_secret, total: order.total };
  } catch (error) {
    // Aucun orphelin : ni commande sans paiement possible, ni PaymentIntent sans commande
    if (intentId) await stripe.paymentIntents.cancel(intentId).catch(() => undefined);
    await prisma.order.delete({ where: { id: order.id } }).catch(() => undefined);
    throw new PaymentProviderError('Création du paiement impossible', { cause: error });
  }
}

/* ── Rejeu idempotent ─────────────────────────────────────────── */

async function replay(order: ExistingOrder): Promise<CheckoutResponse> {
  if (order.status === 'PENDING') {
    return { mode: 'submitted', orderNumber: order.orderNumber, total: order.total };
  }
  if (order.status !== 'AWAITING_PAYMENT') {
    throw new CheckoutConflictError('alreadyProcessed', order.orderNumber);
  }
  if (!order.paymentIntentId) {
    // La première requête est encore en train de créer le PaymentIntent
    throw new CheckoutConflictError('inProgress', order.orderNumber);
  }

  const intent = await stripe.paymentIntents.retrieve(order.paymentIntentId);
  if (!intent.client_secret || intent.status === 'succeeded' || intent.status === 'canceled') {
    throw new CheckoutConflictError('alreadyProcessed', order.orderNumber);
  }

  return { mode: 'payment', orderNumber: order.orderNumber, clientSecret: intent.client_secret, total: order.total };
}

/* ── Compte connecté ──────────────────────────────────────────── */

async function getCheckoutAccount(
  userId: string,
): Promise<{
  phone: string | null;
  billedToId: string;
  billedToEmail: string;
  companyName: string | null;
  billingAddress: string | null;
}> {
  const account = await prisma.user.findUniqueOrThrow({
    
    where: { id: userId },
    select: {
      email: true,
      billingEmail: true,
      phoneNumber: true,
      companyName: true,
      billingAddress: true,
      groupStatus: true,
      needsPickupInfo: true,
      group: {
        select: {
          billingMode: true,
          users: {
            where: { role: 'groupAdmin' },
            select: { id: true, email: true, billingEmail: true, companyName: true, billingAddress: true },
            take: 1,
          },
        },
      },
    },
  });

  // Inscription Google pas terminée : ni facturation ni ramassage, la commande ne peut pas être traitée
  if (account.needsPickupInfo) throw new AppError("profileIncomplete");

  const admin = account.group?.users[0] ?? null;
  const billedToId = resolveBilledToId({
    id: userId,
    groupStatus: account.groupStatus,
    group: account.group && { billingMode: account.group.billingMode, adminId: admin?.id ?? null },
  });

  // Facturation : celle de celui qui paie
  const payer = admin && billedToId === admin.id ? admin : account;
  return {
    phone: account.phoneNumber,
    billedToId,
    billedToEmail: payer.billingEmail ?? payer.email,
    companyName: payer.companyName,
    billingAddress: payer.billingAddress,
  };
}