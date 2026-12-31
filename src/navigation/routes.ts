/**
 * The app's screens and their params. Signed in, the root stack holds the bottom tabs (`Main`) and
 * the screens pushed over them; signed out it holds Sign in. Which set is mounted comes from the
 * session state (`RootNavigator`), the React Navigation auth-flow pattern.
 */
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { CreditAccount, InventoryItem } from '../api/contracts';
import type { AnalyticsKind } from '../features/reports/analyticsView';
import type { Period } from '../lib/reportPeriod';

export type TabParams = {
  Home: undefined;
  /** `query` puts text in the search box (a scan with several matches); `nonce` re-runs it. */
  Sell: { query?: string; nonce?: number } | undefined;
  Products: undefined;
  Credit: undefined;
  More: undefined;
};

export type RootParams = {
  Main: NavigatorScreenParams<TabParams> | undefined;
  Scanner: undefined;
  Customer: undefined;
  Pay: undefined;
  Done: undefined;
  /** From a search row (`item` is drawn at once, then refreshed) or a low-stock row (`id`). */
  ProductDetail: { item: InventoryItem } | { id: string };
  CreditDetail: { account: CreditAccount };
  RecordPayment: { account: CreditAccount };
  /** The stock entry being typed (a new one starts from the Products tab or More). */
  StockEntry: undefined;
  /** One line of the stock entry, by its local key. */
  StockLine: { key: string };
  VendorPicker: undefined;
  EntryEstimates: undefined;
  StockCorrections: undefined;
  Barcodes: undefined;
  Restock: undefined;

  // --- wave 4: reports and accounting (read-only) ---
  Analytics: undefined;
  /** One analytics report, opened from the hub with its period. */
  AnalyticsReport: { kind: AnalyticsKind; period: Period };
  VendorMoney: undefined;
  CustomerMoney: undefined;
  StockValue: undefined;
  Books: undefined;
  Journal: undefined;
  JournalEntry: { id: string };
  Ledger: undefined;
  /** `balance` is the server's balance text when the opener had it (trial balance row). */
  AccountLedger: { accountId: string; name: string; code: string; balance?: string };
  TrialBalance: undefined;
  GstReturns: undefined;
};

export type RootNavigation = NativeStackNavigationProp<RootParams>;
