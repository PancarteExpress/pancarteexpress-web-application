import 'server-only';
import Stripe from 'stripe';

let client: Stripe | null = null;

/** Crée le client au premier usage : le build et les pages sans paiement ne dépendent plus de la clé */
function getStripe(): Stripe {
  if (!client) {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error('STRIPE_SECRET_KEY manquante');
    client = new Stripe(secretKey);
  }
  return client;
}

/** Même usage qu'avant (stripe.paymentIntents.create…) : la vraie instance n'est créée qu'au premier accès */
export const stripe = new Proxy({} as Stripe, {
  get: (_, prop) => Reflect.get(getStripe(), prop),
});