import type { OrderStatus, Prisma, RequestType, ServiceDelay } from '@prisma/client';

/**
 * v1 : pas de paiement par carte, la commande est confirmée tout de suite et facturée à la main.
 * Passer à true en v2 pour réactiver Stripe (champs de carte, PaymentIntent, webhook).
 */
export const CARD_PAYMENTS_ENABLED = false;

export const MAX_QUANTITY = 99;
export const MAX_ADDITIONAL_INFO = 500;
export const REQUEST_TYPES = ['residential', 'commercial'] as const satisfies readonly RequestType[];
export const SERVICE_DELAYS = ['standard24h', 'urgent12h', 'sameDay', 'specificDate'] as const satisfies readonly ServiceDelay[];

/** Commandes confirmées : payées, ou sans paiement requis (services seuls). Exclut AWAITING_PAYMENT */
export const CONFIRMED_ORDER_STATUSES = [
  'PENDING',
  'PAID',
  'COMPLETED',
  'CANCELLED',
] as const satisfies readonly OrderStatus[];

/** Filtre Prisma prêt à l'emploi : commandes confirmées seulement */
export const CONFIRMED_ORDER_WHERE = {
  status: { in: [...CONFIRMED_ORDER_STATUSES] },
} satisfies Prisma.OrderWhereInput;