/**
 * Wave 7: the cafe shapes the app uses, cut down to the fields it reads. Kept apart from
 * `contracts.ts` so the cafe wave stays one block. Each block names the web file it mirrors; the
 * backend class is in brackets (inventory-api `origin/main`, Dec 2026). Times are ISO-8601 UTC
 * instants; money is JSON numbers and every amount is the server's.
 */
import type { BillStatus, CartResponse, InventoryItem, ShopEntitlements } from './contracts';

// --- plan: the one `ShopEntitlements` in `contracts.ts` (waves 4, 5, 6 and 7 read it) ---
export type { ShopEntitlements };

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
  // parity: cafe (menu): the dish details the menu editor reads and sends back
  spicy?: boolean | null;
  description?: string | null;
  photoKey?: string | null;
  cgst?: string | null;
  sgst?: string | null;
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
  /** parity: cafe (menu). False = GST is added on top of the menu's prices. */
  menuPricesIncludeGst?: boolean | null;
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
  /** parity: cafe (pieces): how many times it was printed again; absent on a fresh ticket. */
  reprintCount?: number | null;
  lines: Array<{ lineId: string; name: string; quantity: number; note?: string | null }>;
}

// --- Dine In: `plugins/cafe/src/types/tables.ts` (`CafeTableBoardResponse`) ---

/** One party at a table (`CafeTableGroup`) with its bill, if it has one (`CafeTableBoardResponse.Session`). */
export interface CafeBoardSession {
  groupId: string;
  /** The shared bill and its status; both null without one. A paid bill stays named while its food is out. */
  purchaseId: string | null;
  billStatus: BillStatus | null;
  customerName: string | null;
  /** Who serves the table; null or absent until picked. */
  captainName?: string | null;
  openedAt: string | null;
  amountDue: number | null;
  amountPaid: number | null;
  amountToReturn?: number | null;
  /** Phone orders waiting for the cashier. */
  waitingCount: number;
  /** Phone orders sent but not on a bill. */
  stalledCount: number;
  /** Held only by paid food not yet delivered (or an empty bill): the table can be freed by hand. */
  paidOnly: boolean;
  /** Lines the guest has, by quantity; missing from an older API. */
  itemCount?: number | null;
  /** Bill lines the kitchen has not been sent; missing from an older API. */
  unsentCount?: number | null;
  /** Phone orders in the kitchen and not delivered; missing from an older API. */
  cookingCount?: number | null;
  /** Food with the kitchen: bill rounds not marked served plus `cookingCount`. Missing: no Served step. */
  inKitchenCount?: number | null;
  /** The last Served press, which "Not served yet" takes back. */
  servedAt?: string | null;
  /** Orders this guest placed from a phone; missing from an older API. */
  phoneOrderCount?: number | null;
  /** The shared bill is paid and food is still out: the guest keeps the table until Served or Free table. */
  paidNotServed?: boolean | null;
  /** The last payment: how (CASH, ONLINE, UPI, CARD, CREDIT…), when and how much. */
  lastPaymentMode?: string | null;
  lastPaymentAt?: string | null;
  lastPaymentAmount?: number | null;
  /** When a guest said they paid, on an order the cashier has not checked yet. */
  paidClaimedAt?: string | null;
}

/** The five table colours of the web (`ThemeAccent`). */
export type CafeTableColor = 'navy' | 'teal' | 'indigo' | 'rose' | 'amber';

export interface CafeBoardTable {
  id: string;
  name: string;
  active: boolean;
  color?: CafeTableColor | string | null;
  /** Oldest first; none means the table is free. */
  sessions: CafeBoardSession[];
}

export interface CafeTableBoard {
  multipleCustomers: boolean;
  tables: CafeBoardTable[];
}

/** (`CafeCaptainChoices`) Who can be picked as a table's captain, and the shop's recent captains. */
export interface CaptainPerson {
  name: string;
  kind: 'EMPLOYEE' | 'LOGIN' | string;
}

export interface CaptainChoices {
  people: CaptainPerson[];
  /** Newest first; may hold typed names that are on no list. */
  recent: string[];
}

/** (`CafeQrGroupResponse`) An open session: the target of a merge. */
export interface CafeTableGroup {
  id: string;
  tableId: string;
  tableName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  purchaseId: string | null;
  openedAt: string | null;
}

/** (`CafeServedResponse`) What a Served press or its undo did. */
export interface CafeServed {
  groupId: string;
  servedAt: string | null;
  rounds: number;
  orders: number;
}

/** (`QuotationSummaryDto`) One open bill of this cashier; `tableBill` ones belong to a table. */
export interface CafeOpenBill {
  purchaseId: string;
  status: BillStatus;
  customerName: string | null;
  tokenNo: string | null;
  itemCount: number;
  grandTotal: number | null;
  createdAt: string | null;
  updatedAt?: string | null;
  tableBill?: boolean | null;
}

/** The parts of `AddToCartResponse` the pay sheet's receipt reads beyond `CartResponse`. */
export interface CafeBill extends CartResponse {
  sgstAmount?: number | null;
  cgstAmount?: number | null;
  saleAdditionalDiscountTotal?: number | null;
  deliveryCharge?: number | null;
  otherCharges?: number | null;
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
  // --- parity: cafe (pieces): the rest of `CafeQrCashierOrderResponse` the phone order block reads ---
  /** What the guest chose; absent from an older API means dine in. */
  orderType?: CafeOrderType | null;
  /** The shop customer this phone matches, if any. */
  existingCustomerId?: string | null;
  existingCustomerName?: string | null;
  /** How `paid` was paid, by mode; sums to `paid`. */
  paidBreakdown?: Array<{ mode: CafePaymentMode | string; amount: number }> | null;
  /** `live` every held lot is still held, `expired` at least one is not, `none` nothing held. */
  holdState?: 'live' | 'expired' | 'none' | string | null;
  rejectReason?: string | null;
  lastPaymentMode?: string | null;
  lastPaidAt?: string | null;
  /** Its bill is completed: money goes back only as a return. */
  billed?: boolean | null;
  invoiceNo?: string | null;
  /** The voucher the guest applied, already out of `amount`. */
  voucherCode?: string | null;
  voucherDiscount?: number | null;
  // --- end parity: cafe (pieces) ---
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
  /** parity (tables): the card's accent on Dine In (`navy`, `teal`, `indigo`, `rose`, `amber`); null = none. */
  color?: string | null;
  /** parity (tables): the secret in the printed QR; a new one kills the printed code. */
  qrToken?: string;
  /** parity (tables): the full guest link the table's QR opens, built by the server. */
  orderUrl?: string;
}

/** (`CreateCafeTableRequest` / `UpdateCafeTableRequest`) A missing field is left as it is. */
export interface CafeTableInput {
  name?: string;
  active?: boolean;
  /** parity (tables) */
  sortOrder?: number;
  /** parity (tables): one of the accent names; empty goes back to no colour. */
  color?: string;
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
