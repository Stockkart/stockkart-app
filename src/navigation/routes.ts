/**
 * The app's screens and their params. Signed in, the root stack holds the bottom tabs (`Main`) and
 * the screens pushed over them; signed out it holds Sign in. Which set is mounted comes from the
 * session state (`RootNavigator`), the React Navigation auth-flow pattern.
 */
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { CreditAccount, InventoryItem } from '../api/contracts';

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
  // --- wave 5: staff (HR for owners) ---
  StaffHome: undefined;
  StaffToday: undefined;
  StaffRequests: undefined;
  /** From Today (a person and day), a person's page, or Requests. */
  StaffRecordLeave: { employeeId?: string; date?: string } | undefined;
  StaffPeople: undefined;
  StaffPerson: { id: string };
  /** No `id`: a new person. */
  StaffPersonForm: { id?: string } | undefined;
  StaffSalaries: undefined;
  StaffSalaryMonth: { runId: string };
  StaffSalaryLine: { runId: string; lineId: string };
  StaffAdvances: undefined;
  StaffGiveAdvance: undefined;
  StaffNotices: undefined;
  StaffNewNotice: undefined;
  StaffSettings: undefined;
  // --- end wave 5 ---
};

export type RootNavigation = NativeStackNavigationProp<RootParams>;
