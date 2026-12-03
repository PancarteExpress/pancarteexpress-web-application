import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  CartItem,
  NewProductItem,
  NewServiceRequestItem,
  ProductCartItem,
  ServiceRequestCartItem,
} from '../types/cart';
import type { ServiceSchedule } from '@/features/services/types/schedule';
import type { Service } from '@/features/services/types/services';
import { upgradeInstallationDetails } from '@/features/services/utils/legacyInstallation';
import { MAX_QUANTITY } from '@/lib/orders/constants';
import { randomId } from '@/shared/utils/randomId';

const STORAGE_KEY = 'pancarte-cart';
const STORAGE_VERSION = 8;

const clampQuantity = (q: number): number =>
  Number.isFinite(q) ? Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(q))) : 1;

/** Demande enregistrée avant la v6 : un seul délai, sur la demande */
type LegacyServiceRequest = ServiceRequestCartItem & { schedule?: ServiceSchedule | null };

/**
 * v6 : délai par adresse. Chaque adresse sans délai reçoit celui de sa demande (v5),
 * sinon « Standard 24 h » en résidentiel ; le grand format n'a jamais de délai.
 */
const withAddressSchedules = (items: CartItem[]): CartItem[] =>
  items.map((item) => {
    if (item.kind !== 'serviceRequest') return item;
    const legacy = item as LegacyServiceRequest;
    const fallback: ServiceSchedule | null =
      item.requestType === 'commercial' ? null : (legacy.schedule ?? { delay: 'standard24h' });
    const next: LegacyServiceRequest = {
      ...item,
      addresses: item.addresses.map((a) => (a.schedule === undefined ? { ...a, schedule: fallback } : a)),
    };
    delete next.schedule;
    return next;
  });

/** v7 : emplacement par élément ; v8 : ramassage déplacé vers l'installation (upgradeInstallationDetails fait les deux) */
const withInstallationPlacements = (items: CartItem[]): CartItem[] =>
  items.map((item) =>
    item.kind !== 'serviceRequest'
      ? item
      : {
          ...item,
          addresses: item.addresses.map((a) => ({
            ...a,
            services: a.services.map((s) =>
              s.type === 'installation' ? (upgradeInstallationDetails(s) as Service) : s,
            ),
          })),
        },
  );

// Le localStorage est modifiable par l'utilisateur : on ne garde que les items plausibles
const isCartItem = (value: unknown): value is CartItem => {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string') return false;
  if (v.kind === 'product') return typeof v.productId === 'string' && typeof v.quantity === 'number';
  if (v.kind === 'serviceRequest') return Array.isArray(v.addresses);
  if (v.kind === 'product') {
    return (
      typeof v.productId === 'string' &&
      typeof v.quantity === 'number' &&
      (v.variantId === undefined || typeof v.variantId === 'string')
    );
  }
  return false;
};

// v3 : installations dans un format antérieur ».
const stripLegacyInstallations = (items: CartItem[]): CartItem[] =>
  items.flatMap<CartItem>((item) => {
    if (item.kind !== 'serviceRequest') return [item];

    const addresses = item.addresses
      .map((a) => ({ ...a, services: (a.services ?? []).filter((s) => s.type !== 'installation') }))
      .filter((a) => a.services.length > 0);

    return addresses.length > 0 ? [{ ...item, addresses }] : [];
  });

interface PersistedCart {
  items: CartItem[];
  ownerId: string | null;
}

interface CartState extends PersistedCart {
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  syncOwner: (userId: string | null) => void;
  addProduct: (item: NewProductItem) => void;
  addServiceRequest: (item: NewServiceRequestItem) => string;
  updateQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      ownerId: null,
      hasHydrated: false,

      setHasHydrated: (value) => set({ hasHydrated: value }),

      // Décide si le panier est conservé ou vidé selon l'utilisateur courant
      syncOwner: (userId) =>
        set((state) => {
          if (state.ownerId === userId) return state; // même personne : rien ne change
          if (state.ownerId === null) return { ownerId: userId }; // invité qui se connecte : on garde
          return { items: [], ownerId: userId }; // autre personne : on vide
        }),

      addProduct: (item) =>
        set((state) => {
          const existing = state.items.find(
            (i): i is ProductCartItem =>
              i.kind === 'product' && i.productId === item.productId && i.variantId === item.variantId,
          );
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.id === existing.id
                  ? { ...existing, quantity: clampQuantity(existing.quantity + item.quantity) }
                  : i,
              ),
            };
          }
          return {
            items: [
              ...state.items,
              {
                ...item,
                kind: 'product',
                id: randomId(),
                addedAt: Date.now(),
                quantity: clampQuantity(item.quantity),
              },
            ],
          };
        }),

      addServiceRequest: (item) => {
        const id = randomId();
        set((state) => ({
          items: [
            ...state.items,
            {
              ...item,
              kind: 'serviceRequest',
              id,
              addedAt: Date.now(),
              addresses: structuredClone(item.addresses),
            },
          ],
        }));
        return id;
      },

      updateQuantity: (id, quantity) =>
        set((state) => ({
          items: state.items.map((i) =>
            i.id === id && i.kind === 'product' ? { ...i, quantity: clampQuantity(quantity) } : i,
          ),
        })),

      removeItem: (id) => set((state) => ({ items: state.items.filter((i) => i.id !== id) })),

      clear: () => set({ items: [] }),
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),

      // Ce qui est sauvegardé dans le localStorage
      partialize: (state): PersistedCart => ({ items: state.items, ownerId: state.ownerId }),

      migrate: (persisted, version): PersistedCart => {
        const p = persisted as { items?: unknown; ownerId?: unknown } | undefined;
        // Filtré d'abord : on ne manipule que des items plausibles
        const items = Array.isArray(p?.items) ? p.items.filter(isCartItem) : [];

        // v1 : conservé, considéré comme invité
        if (version === 1) return { items: stripLegacyInstallations(items), ownerId: null };
        // v2 : propriétaire conservé
        if (version >= 2 && version <= 6) {
          return {
            items: withInstallationPlacements(withAddressSchedules(version < 4 ? stripLegacyInstallations(items) : items)),
            ownerId: typeof p?.ownerId === 'string' ? p.ownerId : null,
          };
        }
        // v7 : question du ramassage déplacée des pancartes vers l'installation (même conversion)
        if (version === 7) {
          return { items: withInstallationPlacements(items), ownerId: typeof p?.ownerId === 'string' ? p.ownerId : null };
        }
        if (version !== STORAGE_VERSION) return { items: [], ownerId: null };
        return persisted as PersistedCart;
      },

      merge: (persisted, current) => {
        const p = persisted as Partial<PersistedCart> | undefined;
        return {
          ...current,
          items: Array.isArray(p?.items) ? withAddressSchedules(p.items.filter(isCartItem)) : [],
          ownerId: typeof p?.ownerId === 'string' ? p.ownerId : null,
        };
      },

      onRehydrateStorage: () => (state, error) => {
        if (error) console.error('[cart] Échec de réhydratation', error);
        state?.setHasHydrated(true);
      },
    },
  ),
);