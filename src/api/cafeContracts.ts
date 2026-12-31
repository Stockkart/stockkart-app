/**
 * Wave 7: the cafe shapes the app uses, cut down to the fields it reads. Kept apart from
 * `contracts.ts` so the cafe wave stays one block. Each block names the web file it mirrors; the
 * backend class is in brackets (inventory-api `origin/main`, Dec 2026). Times are ISO-8601 UTC
 * instants; money is JSON numbers and every amount is the server's.
 */
import type { BillStatus, InventoryItem } from './contracts';

// --- plan: `platform/access/src/plan-entitlements.ts` (`ShopEntitlementsResponse`) ---

export interface ShopEntitlements {
  planCode: string | null;
  features: string[];
  enforcement: 'OFF' | 'LOG_ONLY' | 'ENFORCE' | string;
}

// --- menu: `core/product/src/model/types.ts` (`ShopMenuResponse`, `MenuSection`, …) ---

export type FoodType = 'VEG' | 'EGG' | 'NON_VEG';

/** (`MenuRate`) A portion: its id is a frozen slug (`half`, `full`). */
export interface MenuRate {
  id: string;
  name: string;
  price: number;
}

/** (`ExtraOption`) `available: false` = sold out; null = available. */
export interface ExtraOption {
  id: string;
  name: string;
  price: number | null;
  foodType?: FoodType | null;
  available?: boolean | null;
}

/** (`ExtraGroup`) `required` ⇔ `min ≥ 1`; `min ≤ max ≤ options`. */
export interface ExtraGroup {
  id: string;
  name: string;
  required: boolean;
  min: number;
  max: number;
  options: ExtraOption[];
}

/** (`MenuItem`) `sellMode: 'direct'` = a stock lot placed on the menu, sold as the lot. */
export interface MenuItem {
  id: string;
  name: string;
  sellingPrice: number | null;
  sellMode?: 'menu' | 'direct' | string | null;
  inventoryId?: string | null;
  available?: boolean | null;
  rates?: MenuRate[] | null;
  department?: string | null;
  foodType?: FoodType | null;
  extraGroupIds?: string[] | null;
}

export interface MenuSection {
  id: string;
  title: string;
  sortOrder?: number | null;
  items: MenuItem[];
}

export interface ShopMenu {
  id: string | null;
  revision: number | null;
  sections: MenuSection[];
  extraGroups?: ExtraGroup[] | null;
}

/** (`ShopSellCatalogResponse`) The menu as Sell shows it, plus the lots sold straight from stock. */
export interface SellCatalog {
  menu: ShopMenu;
  directStock: InventoryItem[];
}

// --- kitchen tickets: `plugins/cafe/src/types/kot.ts` (`CafeKotTicket`) ---

export type CafeOrderType = 'DINE_IN' | 'TAKE_AWAY';

export interface KotTicket {
  kotId: string;
  purchaseId: string;
  /** The day's ticket number. */
  kotNo: number;
  /** The kitchen station (`KITCHEN`, `BAR`). */
  department: string;
  kind: 'ISSUE' | 'CANCEL' | string;
  tableLabel?: string | null;
  tokenNo?: string | null;
  orderType?: CafeOrderType | null;
  createdAt?: string | null;
  lines: Array<{ lineId: string; name: string; quantity: number; note?: string | null }>;
}

// --- Dine In: `plugins/cafe/src/types/tables.ts` (`CafeTableBoardResponse`) ---

/** One party at a table (`CafeTableGroup`) with its bill, if it has one. */
export interface CafeBoardSession {
  groupId: string;
  purchaseId: string | null;
  billStatus: BillStatus | null;
  customerName: string | null;
  openedAt: string | null;
  amountDue: number | null;
  amountPaid: number | null;
  amountToReturn: number | null;
  /** Phone orders waiting for the cashier. */
  waitingCount: number;
  /** Phone orders sent but not on a bill. */
  stalledCount: number;
  /** Nothing left to do but free the table. */
  paidOnly: boolean;
}

export interface CafeBoardTable {
  id: string;
  name: string;
  active: boolean;
  sessions: CafeBoardSession[];
}

export interface CafeTableBoard {
  multipleCustomers: boolean;
  tables: CafeBoardTable[];
}

// --- phone orders: `plugins/cafe/src/types/tableOrders.ts` (`CafeQrCashierOrderResponse`) ---

export type CafeTableOrderStatus =
  | 'AWAITING_PAYMENT'
  | 'CUSTOMER_SAYS_PAID'
  | 'READY'
  | 'SENT'
  | 'REJECTED';

export type CafePaymentMode = 'CASH' | 'UPI' | 'BANK' | 'CARD';

export interface CafeOrderLine {
  sellableRef: string;
  name: string;
  quantity: number;
  lineTotal: number | null;
  note?: string | null;
  extras?: Array<{ name: string; price: number | null }> | null;
}

/** A guest's phone order, or (`counter: true`) a kitchen press on a table bill. */
export interface CafeTableOrder {
  id: string;
  orderNo: number;
  tableId: string | null;
  tableName: string | null;
  groupId: string | null;
  status: CafeTableOrderStatus | string;
  customerName: string | null;
  customerPhone?: string | null;
  lines: CafeOrderLine[];
  amount: number | null;
  paid: number | null;
  /** Signed: below 0 the shop owes the guest. */
  balance: number | null;
  createdAt: string | null;
  paidClaimedAt?: string | null;
  purchaseId?: string | null;
  kotPending?: boolean | null;
  soldOut?: boolean | null;
  deliveredAt?: string | null;
  counter?: boolean | null;
}

export interface CafeKitchen {
  cooking: CafeTableOrder[];
  delivered: CafeTableOrder[];
}

/** (`CafeQrKotResponse`) */
export interface CafeOrderKotResult {
  order: CafeTableOrder;
  tickets: KotTicket[];
  purchaseId: string | null;
  billError: string | null;
}

/** (`CafeQrPaymentRequest`) At most two legs: cash and one other. */
export interface CafePaymentRequest {
  legs: Array<{ mode: CafePaymentMode; amount: number }>;
  /** What the guest handed over in cash, when more than the cash leg. */
  cashReceived?: number;
}

/** (`CafeQrRefundRequest`) */
export interface CafeRefundRequest {
  mode: CafePaymentMode;
  amount: number;
  reason?: string;
}

// --- Tables & QR: `plugins/cafe/src/types/tables.ts` (`CafeTable`) ---

export interface CafeTable {
  id: string;
  name: string;
  active: boolean;
  sortOrder?: number | null;
}

/** (`CreateCafeTableRequest` / `UpdateCafeTableRequest`) A missing field is left as it is. */
export interface CafeTableInput {
  name?: string;
  active?: boolean;
}

// --- stock: `plugins/cafe/src/types/stock.ts` (`CafeWaste`, `CafeStockCount`) ---

export type CafeWasteReason = 'ROTTEN' | 'SPILLED' | 'EXPIRED' | 'OTHER';

export interface RecordCafeWasteRequest {
  requestId: string;
  productId: string;
  quantity: number;
  reason: CafeWasteReason;
  note?: string;
}

export interface CafeWaste {
  id: string;
  productName: string | null;
  baseUnit: string | null;
  quantity: number;
  deducted: number | null;
  /** Thrown away beyond the system stock. */
  shortfall: number | null;
}

export interface CafeStockSheetLine {
  productId: string;
  name: string;
  baseUnit: string | null;
  systemStock: number;
}

export interface CafeStockSheet {
  lines: CafeStockSheetLine[];
}

export interface SaveCafeStockCountRequest {
  requestId: string;
  lines: Array<{ productId: string; systemAtEntry: number; counted: number }>;
}

export interface CafeStockCount {
  id: string;
  countedAt: string | null;
  lines: Array<{
    productId: string;
    productName: string | null;
    baseUnit: string | null;
    counted: number;
    /** Above 0 = less on the shelf than the system had. */
    loss: number;
  }>;
}
