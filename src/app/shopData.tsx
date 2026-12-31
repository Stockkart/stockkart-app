/**
 * What a shop's screens need to know about the shop beyond its id, loaded once when the shop opens
 * and shared: the user's access (`/shops/me/access`: owner, who may approve corrections), the
 * shop's capabilities (`/shops/me/capabilities`: how prices are entered), the vertical schema's
 * inventory fields, and the packaging units. A screen that needs them waits on `useShopData()`;
 * a failed load shows its error with Retry where it is needed.
 */
import {
  isRegistrationField,
  type PackagingUnit,
  type PricingStyle,
  type SchemaField,
} from '@stockkart/shop-rules';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { ShopAccess, ShopCapabilities } from '../api/contracts';
import type { ActiveShop } from '../state/sessionStore';
import { useServices } from './services';

export interface ShopData {
  access: ShopAccess;
  capabilities: ShopCapabilities;
  /** The schema's inventory fields entered at registration, in schema order. */
  stockFields: SchemaField[];
  units: PackagingUnit[];
  pricing: PricingStyle;
  /** `GROCERY`, `MEDICAL`, … : a stock line's `businessType`. */
  businessType: string;
}

export type ShopDataState =
  | { status: 'loading' }
  | { status: 'ready'; data: ShopData }
  | { status: 'failed'; error: unknown };

interface ShopDataContextValue {
  state: ShopDataState;
  reload(): void;
}

const ShopDataContext = createContext<ShopDataContextValue | null>(null);

/** How the shop enters prices, from its capabilities. */
export function pricingStyleOf(capabilities: ShopCapabilities): PricingStyle {
  if (capabilities.features?.simplePricing) return 'simple';
  if (capabilities.features?.retailPricing) return 'retail';
  return 'full';
}

export function ShopDataProvider({ shop, children }: { shop: ActiveShop; children: ReactNode }) {
  const { client } = useServices();
  const [state, setState] = useState<ShopDataState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    Promise.all([
      client.shopAccess(),
      client.shopCapabilities(),
      client.shopSchemaFull(),
      client.packagingUnits(),
    ]).then(
      ([access, capabilities, schema, units]) => {
        if (!live) return;
        const fields = (schema.entities?.inventory?.fields ?? []).filter(isRegistrationField);
        setState({
          status: 'ready',
          data: {
            access,
            capabilities,
            stockFields: fields,
            units,
            pricing: pricingStyleOf(capabilities),
            businessType: (schema.verticalId || shop.verticalId).toUpperCase(),
          },
        });
      },
      (error: unknown) => {
        if (live) setState({ status: 'failed', error });
      },
    );
    return () => {
      live = false;
    };
  }, [client, shop.shopId, shop.verticalId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const value = useMemo(() => ({ state, reload }), [state, reload]);
  return <ShopDataContext.Provider value={value}>{children}</ShopDataContext.Provider>;
}

export function useShopData(): ShopDataContextValue {
  const value = useContext(ShopDataContext);
  if (!value) throw new Error('useShopData outside ShopDataProvider');
  return value;
}

/** The shop data when a provider is above, else null (wave 4: the More menu gates pages on it). */
export function useShopDataIfAny(): ShopDataContextValue | null {
  return useContext(ShopDataContext);
}
