/**
 * What every screen reaches through React context instead of importing: the API client, the
 * session, the secure store, invoice sharing, opening a web page, and the open bill of the shop in
 * use. `deps.ts` builds the real ones; tests pass fakes to {@link ServicesProvider}.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { ShopClient } from '../api/shopClient';
import type { GoogleSignIn } from '../features/auth/googleSignIn';
import {
  createBillController,
  type BillController,
  type BillState,
} from '../features/sell/billController';
import type { DraftStorage } from '../features/stock/draftStore';
// wave 7: cafe
import type { PunchKeyStore } from '../features/cafe/punchKeys';
// parity: cafe
import type { OrderSound } from '../features/cafe/sound/orderSound';
import type { InvoiceFiles } from '../lib/invoiceFiles';
import type { SessionController, SessionState } from '../state/sessionController';
import type { ActiveShop, SessionStore } from '../state/sessionStore';

export interface Services {
  client: ShopClient;
  session: SessionController;
  store: SessionStore;
  invoices: InvoiceFiles;
  /** Where the stock entry draft is kept on the phone. */
  drafts: DraftStorage;
  /** Opens a web page in the phone's browser. */
  openUrl(url: string): void;
  /** The web app's base URL (`config.WEB_URL`). */
  webUrl: string;
  /** Null when the build has no Google client id. */
  googleSignIn: GoogleSignIn | null;
  appVersion: string;
  /** wave 7: the kitchen-ticket press keys parked per cafe bill (survive closing the app). */
  punchKeys: PunchKeyStore;
  // --- parity: cafe ---
  /** The new-order beep and the cashier's stored choice; absent means silent (tests). */
  orderSound?: OrderSound;
  // --- end parity: cafe ---
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({ value, children }: { value: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices outside ServicesProvider');
  return services;
}

/** The session state, re-rendering on every change. */
export function useSession(): SessionState {
  const { session } = useServices();
  return useSyncExternalStore(session.subscribe, session.state, session.state);
}

/** The shop in use; only valid under the signed-in navigator. */
export function useShop(): ActiveShop {
  const state = useSession();
  if (state.phase !== 'ready') throw new Error('useShop outside a ready session');
  return state.shop;
}

const BillContext = createContext<BillController | null>(null);

/** One bill controller per shop, restored from the store when the shop opens. */
export function BillProvider({ shop, children }: { shop: ActiveShop; children: ReactNode }) {
  const { client, store } = useServices();
  const controller = useMemo(
    () =>
      createBillController({
        client,
        store,
        shopId: shop.shopId,
        businessType: shop.verticalId,
      }),
    [client, store, shop.shopId, shop.verticalId],
  );
  useEffect(() => {
    controller.restore().catch((error: unknown) => console.warn('[bill] restore', error));
  }, [controller]);
  return <BillContext.Provider value={controller}>{children}</BillContext.Provider>;
}

export function useBill(): { bill: BillController; state: BillState } {
  const bill = useContext(BillContext);
  if (!bill) throw new Error('useBill outside BillProvider');
  const state = useSyncExternalStore(bill.subscribe, bill.state, bill.state);
  return { bill, state };
}

// --- wave 7: cafe ---
/** Puts another bill controller (a cafe table's) under `useBill()` for the screens inside. */
export function BillScope({
  controller,
  children,
}: {
  controller: BillController;
  children: ReactNode;
}) {
  return <BillContext.Provider value={controller}>{children}</BillContext.Provider>;
}
// --- end wave 7 ---
