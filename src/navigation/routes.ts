/**
 * The app's screens and their params. Signed in, the root stack holds the bottom tabs (`Main`) and
 * the screens pushed over them; signed out it holds Sign in. Which set is mounted comes from the
 * session state (`RootNavigator`), the React Navigation auth-flow pattern.
 */
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type {
  CreditAccount,
  InventoryItem,
  LotDetail,
  SaleSummary,
  VendorBill,
  VendorBillSummary,
} from '../api/contracts';
import type { CountBill } from '../features/sales/countBill';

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
  /** From a purchase bill's "Count this bill": its batches start on the count list. */
  StockCorrections: { bill?: CountBill } | undefined;
  Barcodes: undefined;
  Restock: undefined;

  // --- wave 2: sales ---
  History: undefined;
  /** History on Sales, to pick the bill a customer is returning from. */
  ReturnToCustomer: undefined;
  /** History on Purchases, to pick the bill going back to the supplier. */
  ReturnToVendor: undefined;
  SaleDetail: { sale: SaleSummary };
  CustomerReturn: { sale: SaleSummary };
  VendorBill: { id: string; summary?: VendorBillSummary };
  VendorReturn: { bill: VendorBill; lots: LotDetail[] };
  ReturnDone: {
    kind: 'customer' | 'vendor';
    id: string;
    number: string | null;
    amount: number;
  };
  SellEstimates: undefined;
  EstimateDetail: { id: string };
  EstimateEdit: { id: string };
  Pricing: undefined;
  PriceEdit: { item: InventoryItem };
};

export type RootNavigation = NativeStackNavigationProp<RootParams>;
