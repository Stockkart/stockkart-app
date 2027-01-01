/**
 * The composition root: the one place the real (Expo-backed) pieces are built and bound together.
 * Screens get them through `ServicesProvider`; tests build their own with fakes.
 */
import Constants from 'expo-constants';
import { Linking } from 'react-native';

import { createShopClient } from '../api/shopClient';
import { createTransport } from '../api/transport';
import { API_URL, WEB_URL } from '../config';
import { nativeGoogleSignIn } from '../features/auth/nativeGoogleSignIn';
import { planExpirySignal } from '../features/plan/planExpiry';
import { expoDraftStorage } from '../features/stock/expoDraftStorage';
import { expoInvoiceFiles } from '../lib/expoInvoiceFiles';
import { createSessionController, type SessionController } from '../state/sessionController';
import { expoSecureStorage } from '../state/expoStorage';
import { createSessionStore } from '../state/sessionStore';
// wave 7: cafe
import { punchKeyStore } from '../features/cafe/punchKeys';
// parity: cafe
import { expoOrderSoundPlayer } from '../features/cafe/sound/expoOrderSound';
import { orderSoundOver } from '../features/cafe/sound/orderSound';
import type { Services } from './services';

export function createServices(): Services {
  const store = createSessionStore(expoSecureStorage);
  // The client reads the token and shop from the session, and tells it when a token is refused.
  let session: SessionController | null = null;
  const client = createShopClient({
    transport: createTransport(),
    baseUrl: API_URL,
    token: () => session?.token() ?? null,
    shopId: () => session?.shopId() ?? null,
    onSessionEnded: () => session?.sessionEnded(),
    onPlanExpired: () => planExpirySignal.notify(),
  });
  session = createSessionController({ client, store });
  return {
    client,
    session,
    store,
    invoices: expoInvoiceFiles,
    drafts: expoDraftStorage,
    openUrl: (url) => {
      void Linking.openURL(url).catch((error: unknown) => console.warn('[link]', error));
    },
    webUrl: WEB_URL,
    googleSignIn: nativeGoogleSignIn,
    appVersion: Constants.expoConfig?.version ?? '',
    punchKeys: punchKeyStore(expoSecureStorage),
    // --- parity: cafe ---
    orderSound: orderSoundOver(expoOrderSoundPlayer, expoSecureStorage),
    // --- end parity: cafe ---
  };
}
