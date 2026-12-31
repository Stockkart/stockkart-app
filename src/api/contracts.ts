/**
 * The request and response shapes the app uses, copied from the web app (inventory-platform) and
 * cut down to the fields the app reads. Each block names the web file it mirrors; the backend
 * class is in brackets. When the API changes one of these, the web copy and this copy change in
 * the same step (API first, then web, then this app).
 *
 * Money arrives as JSON numbers (Java `BigDecimal`); ids are strings.
 */
import type { SchemaField, StockItemRequest } from '@stockkart/shop-rules';

/** `platform/contracts/src/index.ts` `ApiResponse<T>` (`com.inventory.common…ApiResponse`). */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  error?: string;
}

// --- auth and shops: `platform/session/src/model/auth.types.ts` ---

export interface LoginRequest {
  email?: string;
  password?: string;
  /** Google ID token; with `loginType: 'google'` instead of email + password. */
  idToken?: string;
  loginType?: 'google';
}

export interface SessionUser {
  userId: string;
  role: string;
  /** The active shop; null for an account with no shop yet. */
  shopId: string | null;
  email?: string;
  name?: string;
  phone?: string;
}

/** (`LoginResponse`) Tokens last 7 days; there is no refresh call. */
export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
  shop?: { name?: string } | null;
}

export interface LogoutRequest {
  userId: string;
  accessToken: string;
}

/** (`UserShopDto`) One shop the user can open. */
export interface ShopMembership {
  shopId: string;
  shopName: string;
  role: string;
  relationship: 'OWNER' | 'INVITED' | null;
  joinedAt?: string;
}

/** (`UserShopListResponse`) */
export interface UserShopListResponse {
  data: ShopMembership[];
}

/** (`ShopSchemaResponse`) Only the vertical is read: it is the bill's `businessType`. */
export interface ShopSchema {
  verticalId: string;
}

// --- dashboard: (`DashboardResponse`) ---

export interface DashboardResponse {
  keyMetrics: {
    totalProducts: number | null;
    totalRevenueToday: number | null;
    ordersToday: number | null;
    lowStockItemsCount: number | null;
    averageOrderValue: number | null;
    totalCustomers: number | null;
  } | null;
  lowStockItems: Array<{
    inventoryId: string;
    name: string | null;
    currentCount: number | null;
    threshold: number | null;
    lotId?: string | null;
    barcode?: string | null;
  }> | null;
  revenueBreakdown: {
    today: number | null;
    yesterday: number | null;
    thisWeek: number | null;
    thisMonth: number | null;
    /** Percentage change from yesterday. */
    percentageChangeToday: number | null;
  } | null;
  salesTrend: {
    last7Days: Array<{ date: string; revenue: number | null; orderCount: number | null }> | null;
    bestDayRevenue?: number | null;
    bestDayDate?: string | null;
  } | null;
}

// --- inventory: `core/product/src/model/types.ts` `InventoryItem`, `search.types.ts` ---

export interface InventoryItem {
  /** The batch (lot) document id: what a bill line points at (`inventory:<id>`). */
  id: string;
  lotId: string;
  barcode: string | null;
  name: string | null;
  companyName: string | null;
  maximumRetailPrice: number | null;
  /** Absent when the user's role may not see costs. */
  costPrice?: number | null;
  priceToRetail: number | null;
  currentCount: number | null;
  /** Physical stock minus open bills' reservations (shop-wide). */
  availableCount?: number | null;
  location?: string | null;
  expiryDate?: string | null;
  batchNo?: string | null;
  hsn?: string | null;
  sgst?: string | null;
  cgst?: string | null;
  baseUnit?: string | null;
  /** Vertical-specific fields (e.g. a pharmacy's batch and expiry). */
  verticalFields?: Record<string, unknown> | null;
}

export type SearchSurface = 'product-search' | 'scan-sell';

/** (`SearchRequest`) */
export interface SearchRequest {
  text: string;
  textMode: 'pattern';
  filters: [];
  match: 'all';
  facets: [];
  sort: null;
  /** Zero-based. */
  page: number;
  size: number;
  /** False hides sold-out batches (selling); true shows them (looking up). */
  includeZeroStock: boolean;
  surface: SearchSurface;
}

/** (`SearchResponse`) */
export interface SearchResponse {
  data: InventoryItem[];
  page: { page: number; size: number; totalItems: number; totalPages: number };
}

// --- bills: `core/product/src/model/types.ts` `CartResponse`, `AddToCartDto` ---

export interface CartLine {
  sellableRef?: string | null;
  inventoryId?: string | null;
  name: string;
  quantity: number;
  saleUnit?: string | null;
  maximumRetailPrice: number | null;
  priceToRetail: number | null;
  totalAmount: number | null;
  sgst?: string | null;
  cgst?: string | null;
}

export type BillStatus = 'CREATED' | 'PENDING' | 'COMPLETED' | string;

/** (`AddToCartResponse`) One bill as the server holds it; every total is the server's. */
export interface CartResponse {
  purchaseId: string;
  invoiceId?: string | null;
  invoiceNo?: string | null;
  businessType?: string;
  items: CartLine[];
  subTotal: number | null;
  taxTotal: number | null;
  discountTotal?: number | null;
  grandTotal: number | null;
  status: BillStatus;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  paymentMethod?: string | null;
}

/** (`CreateQuotationRequest`) Opens a new empty bill. */
export interface CreateBillRequest {
  businessType: string;
}

/**
 * (`AddToCartRequest.CartItem`) `quantity` is a change: +1 adds one, −1 takes one off. A retail
 * line is named by its batch id in `id` (the server answers "ID is required for item" to a
 * `sellableRef` alone outside the cafe; the web's Scan & Sell sends `id` too).
 */
export interface CartItemChange {
  id: string;
  quantity: number;
}

/** (`AddToCartRequest`) */
export interface AddToCartRequest {
  businessType: string;
  purchaseId: string;
  items: CartItemChange[];
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
}

/** `platform/contracts` `PaymentMethod`; the app sends the first three only. */
export type PaymentMethod = 'CASH' | 'ONLINE' | 'CREDIT';

/** (`UpdatePurchaseStatusRequest`) */
export interface UpdateBillStatusRequest {
  purchaseId: string;
  status: 'CREATED' | 'PENDING' | 'COMPLETED';
  paymentMethod: PaymentMethod;
  cashAmount?: number;
  onlineAmount?: number;
  creditAmount?: number;
}

// --- customers: `core/user/src/model` (`CustomerDto`, `CustomerListResponse`) ---

export interface Customer {
  customerId: string;
  name: string | null;
  phone: string | null;
  isGeneral?: boolean | null;
}

export interface CustomerListResponse {
  data: Customer[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// --- credit: `core/credit/src/model/types.ts` ---

export type CreditPartyType = 'CUSTOMER' | 'VENDOR';

/** (`CreditAccountResponse`) `currentBalance` > 0 on a customer = the customer owes the shop. */
export interface CreditAccount {
  id: string;
  partyType: CreditPartyType;
  partyId: string;
  partyDisplayName: string;
  partyPhone?: string | null;
  currentBalance: number;
  status?: 'CLEAR' | 'DUE' | 'ADVANCE' | null;
  lastEntryAt?: string | null;
}

/** (`CreditEntryResponse`) */
export interface CreditEntry {
  id: string;
  entryType: string;
  direction: string;
  amount: number;
  balanceAfter: number;
  note?: string | null;
  paymentMethod?: string | null;
  referenceType?: string | null;
  createdAt: string;
}

/** (`CreditEntriesPageResponse`) */
export interface CreditEntriesPage {
  entries: CreditEntry[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

/** `CreditSettlementPaymentMethod` minus ADJUSTMENT (write-offs stay on the computer). */
export type SettlementMethod = 'CASH' | 'UPI' | 'BANK' | 'CARD';

/** (`CreateCreditSettlementRequest`) */
export interface CreateSettlementRequest {
  partyType: CreditPartyType;
  partyId: string;
  partyDisplayName: string;
  partyPhone?: string;
  amount: number;
  paymentMethod: SettlementMethod;
  note?: string;
  /**
   * One id per attempt: the server returns the entry it already has for a key it has seen, so a
   * retry after a lost answer does not post the payment twice.
   */
  sourceKey?: string;
}

// --- shop access and capabilities: `platform/access`, `platform/session` (`ShopAccessResponse`, `ShopCapabilitiesResponse`) ---

/** (`GET /shops/me/access`) Only the parts the app reads. */
export interface ShopAccess {
  role: string;
  owner: boolean;
  stockCorrection?: { canCreate: boolean; canApprove: boolean } | null;
  modules?: Record<string, boolean> | null;
}

/** (`GET /shops/me/capabilities`) */
export interface ShopCapabilities {
  sellSurface?: string | null;
  features?: {
    retailPricing?: boolean;
    simplePricing?: boolean;
    customerReturn?: boolean;
    vendorReturn?: boolean;
  } | null;
}

/** (`GET /shops/me/schema`, `ShopSchemaResponse`) with its inventory fields. */
export interface ShopSchemaFull {
  verticalId: string;
  entities?: Record<string, { fields?: SchemaField[] | null }> | null;
}

// --- vendors: `core/user/src/model` (`VendorDto`, `CreateVendorRequest`) ---

export interface Vendor {
  vendorId: string;
  name: string;
  companyName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  gstinUin?: string | null;
  postalAddress?: { stateCode?: string | null; city?: string | null } | null;
  defaultTaxTreatment?: 'INCLUSIVE' | 'EXCLUSIVE' | null;
}

export interface CreateVendorRequest {
  name: string;
  contactPhone?: string;
  contactEmail?: string;
  companyName?: string;
  gstinUin?: string;
  /** Needed when there is no GSTIN: the 2-digit GST state code. */
  postalAddress?: { stateCode: string; city?: string };
}

// --- catalog prefill: `core/product/src/model/types.ts` (`ProductSuggestionDto`) ---

export interface ProductSuggestion {
  id: string;
  barcode?: string | null;
  name: string;
  companyName?: string | null;
  hsn?: string | null;
  baseUnit?: string | null;
  unitConversions?: { unit?: string | null; factor?: number | null } | null;
  itemType?: string | null;
  itemTypeDegree?: number | null;
}

/** (`InventoryDetailResponse`) The last batch of a product, for prefill. */
export interface LastInventory {
  location?: string | null;
  maximumRetailPrice?: number | null;
  costPrice?: number | null;
  priceToRetail?: number | null;
  sellingPrice?: number | null;
  sgst?: string | null;
  cgst?: string | null;
  hsn?: string | null;
  baseUnit?: string | null;
  unitsPerPack?: number | null;
  unitConversions?: { unit?: string | null; factor?: number | null } | null;
  batchNo?: string | null;
  expiryDate?: string | null;
  verticalFields?: Record<string, unknown> | null;
}

/** (`HsnGstRatesResponse`) */
export interface HsnGstRates {
  hsn: string;
  matchedHsn?: string | null;
  rates: Array<{ gstRate: number; cgst: number; sgst: number }>;
  known: boolean;
  description?: string | null;
}

// --- purchase bill: `PurchaseTaxPreviewRequest/Response`, `BulkCreateInventoryRequest`, `VendorPurchaseInvoiceRequest` ---

export type TaxTreatment = 'INCLUSIVE' | 'EXCLUSIVE';

/** (`ChargeGst`) How GST applies to a delivery or other charge. */
export interface ChargeGst {
  mode: 'NONE' | 'ITEM_RATES' | 'FIXED' | 'OFF_INVOICE';
  /** Only with FIXED: 5, 12, 18, 28 or 40. */
  ratePct?: number;
}

export interface PurchasePreviewRequest {
  vendorId?: string;
  taxTreatment?: TaxTreatment | null;
  items: StockItemRequest[];
  shippingCharge?: number;
  otherCharges?: number;
  overallDiscount?: number;
  roundOff?: number;
  shippingGst?: ChargeGst;
  otherChargesGst?: ChargeGst;
}

export interface PurchasePreview {
  taxTreatment?: TaxTreatment | null;
  taxTreatmentSource?: 'STATED' | 'LINES' | 'VENDOR' | 'NONE' | null;
  /** A message when the stated or vendor treatment disagrees with the lines; null otherwise. */
  taxTreatmentConflict?: string | null;
  lineSubTotal: number;
  taxTotal: number;
  chargesTax?: number | null;
  itemsTotal?: number | null;
  invoiceTotal: number;
  productCount?: number | null;
  totalQuantity?: number | null;
}

export interface VendorInvoiceHeader {
  /** Blank: the server makes an `AUTO-…` bill (stock with no vendor bill number). */
  invoiceNo: string;
  invoiceDate: string;
  lineSubTotal: number;
  taxTotal: number;
  invoiceTotal: number;
  shippingCharge?: number;
  otherCharges?: number;
  overallDiscount?: number;
  roundOff?: number;
  shippingGst?: ChargeGst;
  otherChargesGst?: ChargeGst;
  taxTreatment?: TaxTreatment;
  confirmTaxTreatment?: boolean;
  paymentMethod: string;
  /** What is paid now; the rest becomes vendor credit. Always sent. */
  paidAmount: number;
}

export interface BulkStockRequest {
  vendorId: string;
  vendorPurchaseInvoice: VendorInvoiceHeader;
  items: StockItemRequest[];
}

export interface BulkStockResponse {
  items: Array<{ id: string; lotId?: string | null; barcode?: string | null }>;
  totalCreated?: number | null;
  createdCount?: number | null;
  vendorPurchaseInvoiceId?: string | null;
}

/** (`ParsedInventoryListResponse`) Bill-photo scan: rows only, never the vendor or bill number. */
export interface ParsedBill {
  items: Array<Partial<StockItemRequest> & { unitConversions?: { factor?: number | null } | null }>;
  totalItems: number;
}

// --- entry estimates: `stockEntryEstimates.api.ts` (`StockEntryEstimate*`) ---

export type EstimateState = 'OPEN' | 'LOCKED' | 'CONVERTED' | 'DISCARDED';

export interface EntryEstimateSummary {
  id: string;
  estimateNo: string;
  state: EstimateState;
  vendorId?: string | null;
  vendorInvoiceNo?: string | null;
  itemCount: number;
  invoiceTotal?: number | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  taxable: boolean;
  awaitingConversion: boolean;
}

export interface EntryEstimateList {
  estimates: EntryEstimateSummary[];
  total: number;
  page: number;
  size: number;
  totalPages: number;
}

export interface EntryEstimate {
  id: string;
  estimateNo: string;
  state: EstimateState;
  vendorId?: string | null;
  vendorInvoiceNo?: string | null;
  vendorInvoiceDate?: string | null;
  lines: StockItemRequest[];
  lineSubTotal?: number | null;
  taxTotal?: number | null;
  invoiceTotal?: number | null;
  vendorPurchaseInvoiceId?: string | null;
}

/** (`UpsertStockEntryEstimateRequest`) A non-null `lines` replaces the whole list. */
export interface UpsertEntryEstimate {
  vendorId?: string;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: string;
  lineSubTotal?: number;
  taxTotal?: number;
  invoiceTotal?: number;
  lines: StockItemRequest[];
}

// --- stock corrections: `InventoryCorrectionController` ---

export type CorrectionLineStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | string;

export interface CorrectionLine {
  lineId: string;
  inventoryId: string;
  productName?: string | null;
  previousCurrentCount: number;
  requestedCurrentCount: number;
  status: CorrectionLineStatus;
  rejectionReason?: string | null;
  processedAt?: string | null;
}

export interface Correction {
  id: string;
  status: string;
  note?: string | null;
  createdAt?: string | null;
  lines: CorrectionLine[];
}

export interface CorrectionList {
  corrections: Correction[];
  page: { page: number; size: number; totalItems: number; totalPages: number };
}

export interface CreateCorrectionRequest {
  note?: string;
  lines: Array<{ inventoryId: string; requestedCurrentCount: number }>;
}

// --- barcodes: `barcodes.api.ts` (`BarcodePoolItemDto`) ---

export type BarcodeStatus = 'UNUSED' | 'ATTACHED' | 'DELETE_REQUESTED';

export interface BarcodeItem {
  id?: string | null;
  code: string;
  status: 'UNUSED' | 'ATTACHED' | string;
  source?: 'GENERATED' | 'EXISTING' | string;
  productId?: string | null;
  batchId?: string | null;
  labelName?: string | null;
  labelCompany?: string | null;
  productCount?: number | null;
  createdAt?: string | null;
  deleteRequestedAt?: string | null;
  deleteRequestedByName?: string | null;
}

// --- restock: `purchaseSuggestions.types.ts` (`PurchaseSuggestionsResponse`) ---

export interface RestockItem {
  productId: string;
  name?: string | null;
  companyName?: string | null;
  barcode?: string | null;
  baseUnitLabel?: string | null;
  packUnitLabel?: string | null;
  packSize?: number | null;
  status: 'OUT_OF_STOCK' | 'LOW' | 'TOO_NEW';
  soldLast30: number;
  dailySale: number;
  stock: number;
  usableStock: number;
  daysLeft?: number | null;
  suggestedQuantity?: number | null;
  suggestedPacks?: number | null;
  vendorId?: string | null;
  vendorName?: string | null;
  unitCost?: number | null;
  estimatedCost?: number | null;
  trendPercent?: number | null;
}

export interface RestockResponse {
  coverDays: number;
  counts: { toBuy: number; outOfStock: number; tooNew: number };
  items: RestockItem[];
}

// ======================================================================================
// --- wave 4: reports and accounting (read-only). Field names copied from the Java DTOs on
// inventory-api `main` (2dffc498); only the fields the phone reads. Money is a JSON number.
// ======================================================================================

// --- plan: `platform/access/src/plan-entitlements.ts` (`ShopEntitlementsResponse`) ---

/** (`GET /plans/shop/entitlements`) The parts the app reads. */
export interface ShopEntitlements {
  planCode?: string | null;
  features?: string[] | null;
  enforcement?: 'OFF' | 'LOG_ONLY' | 'ENFORCE' | null;
}

// --- analytics: `core/analytics/src/model/*.ts` (`*AnalyticsResponse`) ---

/** UTC instants; the end is inclusive. */
export interface AnalyticsPeriodQuery {
  startDate: string;
  endDate: string;
}

export interface RevenueSummary {
  totalRevenue: number;
  totalPurchases: number;
  averageOrderValue: number;
  totalTax: number;
  totalDiscount: number;
}

export interface SalesAnalytics {
  summary: RevenueSummary;
  topProducts?: Array<{
    inventoryId: string;
    productName: string;
    companyName?: string | null;
    totalQuantitySold: number;
    totalRevenue: number;
    numberOfSales: number;
  }> | null;
  periodComparison?: {
    revenueChangePercent?: number | null;
    purchaseCountChangePercent?: number | null;
  } | null;
}

export interface ProductProfit {
  inventoryId: string;
  productName: string;
  companyName?: string | null;
  totalQuantitySold: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  marginPercent: number;
}

export interface ProfitAnalytics {
  totalRevenue: number;
  totalCost: number;
  totalGrossProfit: number;
  overallMarginPercent: number;
  totalItemsSold: number;
  totalPurchases: number;
  lowMarginProducts?: ProductProfit[] | null;
  meta?: { lowMarginThreshold?: number } | null;
}

export type InventoryAnalyticsList =
  | 'lowStockItems'
  | 'notSellingItems'
  | 'deadStockItems'
  | 'expiringSoonItems'
  | 'expiredItems';

export interface InventoryAnalyticsRow {
  inventoryId: string;
  productName: string;
  companyName?: string | null;
  currentCount: number;
  daysSinceReceived?: number | null;
  daysUntilExpiry?: number | null;
  costValue?: number | null;
  expiryDate?: string | null;
}

export interface InventoryAnalytics {
  summary: {
    totalProducts: number;
    lowStockProducts: number;
    expiredProducts: number;
    expiringSoonProducts: number;
    deadStockProducts: number;
    totalCostValue: number;
    totalRetailValue: number;
    totalPotentialProfit: number;
  };
  lowStockItems?: InventoryAnalyticsRow[] | null;
  notSellingItems?: InventoryAnalyticsRow[] | null;
  deadStockItems?: InventoryAnalyticsRow[] | null;
  expiringSoonItems?: InventoryAnalyticsRow[] | null;
  expiredItems?: InventoryAnalyticsRow[] | null;
  listTotals?: Partial<Record<InventoryAnalyticsList, number>> | null;
}

export interface VendorAnalytics {
  totalVendors: number;
  totalInventoryValue: number;
  totalRevenue: number;
  totalExpiredStockValue: number;
  top3VendorRevenuePercentage?: number | null;
  vendorRevenueAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    totalRevenue: number;
    grossProfit: number;
    marginPercent: number;
    totalItemsSold: number;
  }> | null;
}

export interface CustomerAnalytics {
  summary: {
    totalCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    averageSpendPerCustomer: number;
  };
  topCustomers?: Array<{
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    totalPurchases: number;
    totalRevenue: number;
    purchaseCountInPeriod?: number | null;
  }> | null;
  meta?: { totalPurchases?: number } | null;
}

export interface ProductAnalytics {
  summary?: {
    quantitySold?: number | null;
    revenue?: number | null;
    numberOfBills?: number | null;
    averagePrice?: number | null;
  } | null;
  /** Top products, then an "Other (n)" row whose `productId` is null. */
  products?: Array<{
    productId?: string | null;
    name: string;
    quantitySold: number;
    revenue: number;
    numberOfSales: number;
  }> | null;
}

// --- MIS: `core/mis/src/api/mis.api.ts`, `core/mis/src/model/types.ts` (`Mis*ReportResponse`) ---

export type MisMoneyFilter =
  | 'ALL'
  | 'HAS_CASH'
  | 'HAS_ONLINE'
  | 'HAS_CREDIT'
  | 'FULLY_PAID'
  | 'MIXED';

/** Days `yyyy-MM-dd`, `to` included; `size` is capped at 200 by the server. */
export interface MisMoneyQuery {
  from: string;
  to: string;
  /** `PURCHASE,PAYMENT,RETURN,CREDIT_CHARGE` (vendor) or `SALE,COLLECTION,REFUND,CREDIT_CHARGE`. */
  txnTypes?: string[];
  q?: string;
  page?: number;
  size?: number;
}

export interface MisMoneyRow {
  txnId: string;
  txnType: string;
  txnTypeLabel?: string | null;
  partyId?: string | null;
  partyName?: string | null;
  txnDate: string;
  refNo?: string | null;
  againstRefNo?: string | null;
  totalAmount: number;
  cashAmount: number;
  onlineAmount: number;
  creditAmount: number;
  balanceAfter: number;
  opening: boolean;
}

export interface MisMoneySummary {
  openingBalanceTotal: number;
  periodCashTotal: number;
  periodOnlineTotal: number;
  periodCreditTotal: number;
  periodPurchaseOrSaleTotal: number;
  /** Today's balance, not the balance at `to`. */
  currentBalanceTotal: number;
}

export interface MisMoneyReport {
  from: string;
  to: string;
  summary: MisMoneySummary;
  rows: MisMoneyRow[];
  page: number;
  size: number;
  totalItems: number;
}

export interface MisSalesQuery {
  from: string;
  to: string;
  page?: number;
  size?: number;
}

export interface MisSalesRow {
  date: string;
  orderCount: number;
  cash: number;
  online: number;
  credit: number;
  grandTotal: number;
  tax: number;
  profit: number;
  refundCount: number;
  refundAmount: number;
  netSales: number;
}

export interface MisSalesReport {
  from: string;
  to: string;
  summary: {
    count: number;
    gross: number;
    tax: number;
    cashTotal: number;
    onlineTotal: number;
    creditTotal: number;
    profit: number;
    refundCount: number;
    refundAmount: number;
    netSales: number;
  };
  rows: MisSalesRow[];
  page: number;
  size: number;
  totalItems: number;
}

export interface MisStockQuery {
  q?: string;
  lowStockOnly?: boolean;
  deadStockOnly?: boolean;
  page?: number;
  size?: number;
}

export interface MisStockRow {
  inventoryId: string;
  name: string;
  barcode?: string | null;
  lotId?: string | null;
  onHand: number;
  costValue: number;
  sellValue: number;
  lowStock: boolean;
  deadStock: boolean;
}

export interface MisStockReport {
  summary: {
    lotCount: number;
    onHandQty: number;
    costValuation: number;
    sellValuation: number;
    potentialProfit: number;
    lowStockCount: number;
    deadStockCount: number;
  };
  rows: MisStockRow[];
  page: number;
  size: number;
  totalItems: number;
}

export type MisReport = 'vendor-money' | 'customer-money' | 'sales' | 'stock';
export type MisFileKind = 'pdf' | 'excel';

// --- accounting: `core/accounting/src/api/accounting.api.ts` (`*Response` DTOs) ---

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type NormalBalance = 'DEBIT' | 'CREDIT';
export type JournalStatus = 'POSTED' | 'REVERSED' | 'VOID';
export type JournalSource =
  | 'OPENING_BALANCE'
  | 'VENDOR_PURCHASE_INVOICE'
  | 'VENDOR_PURCHASE_RETURN'
  | 'SALE'
  | 'SALES_RETURN'
  | 'CUSTOMER_SETTLEMENT'
  | 'VENDOR_PAYMENT'
  | 'VENDOR_CREDIT_CHARGE'
  | 'CUSTOMER_CREDIT_CHARGE'
  | 'PAYROLL_RUN'
  | 'STAFF_ADVANCE'
  | 'SALARY_PAYMENT'
  | 'INVENTORY_CORRECTION'
  | 'MANUAL'
  | 'REVERSAL';

export interface AccountingAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
}

/** (`TrialBalanceResponse.Row`) At most one of the two balances is above 0. */
export interface TrialBalanceRow {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  normalBalance: NormalBalance;
  debitTurnover: number;
  creditTurnover: number;
  debitBalance: number;
  creditBalance: number;
}

export interface TrialBalance {
  asOf: string;
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
}

export interface JournalLine {
  lineIndex: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  partyDisplayName?: string | null;
  memo?: string | null;
}

export interface JournalEntry {
  id: string;
  entryNo: string;
  txnDate: string;
  postedAt: string;
  sourceType: JournalSource;
  status: JournalStatus;
  reversesEntryId?: string | null;
  reversedByEntryId?: string | null;
  narration?: string | null;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
}

export interface JournalEntriesPage {
  entries: JournalEntry[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface LedgerRow {
  id: string;
  journalEntryId: string;
  journalEntryNo: string;
  sourceType: JournalSource;
  txnDate: string;
  postedAt: string;
  debit: number;
  credit: number;
  /** The account's all-time balance right after this row, in its normal-balance sign. */
  balanceAfter: number;
  partyDisplayName?: string | null;
  narration?: string | null;
}

export interface LedgerPage {
  account: AccountingAccount;
  entries: LedgerRow[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

// --- taxes: `core/taxation/src/model/*.ts` (`Gstr1ReportResponse`, `Gstr2…`, `Gstr3b…`) ---

export interface GstHsnIssue {
  documentNo: string;
  itemName: string;
  hsn?: string | null;
}

export interface GstHsnSummary {
  noOfHsn: number;
  totalTaxableValue: number;
  totalIntegratedTax: number;
  totalCentralTax: number;
  totalStateUtTax: number;
}

export interface Gstr1Report {
  period: string;
  shopGstin?: string | null;
  'b2b,sez,de'?: {
    summary?: {
      noOfRecipients: number;
      noOfInvoices: number;
      totalInvoiceValue: number;
      taxableValue: number;
    } | null;
  } | null;
  b2cl?: { summary?: { noOfInvoices: number; totalTaxableValue: number } | null } | null;
  b2cs?: { summary?: { totalTaxableValue: number } | null } | null;
  cdnr?: { summary?: { noOfNotes: number; totalTaxableValue: number } | null } | null;
  cdnur?: { summary?: { noOfNotes: number; totalTaxableValue: number } | null } | null;
  'hsn(b2b)'?: { summary?: GstHsnSummary | null } | null;
  'hsn(b2c)'?: { summary?: GstHsnSummary | null } | null;
  docs?: { summary?: { totalNumber: number; cancelled: number } | null } | null;
  hsnIssues?: GstHsnIssue[] | null;
}

export interface Gstr2Summary {
  noOfSuppliers?: number | null;
  noOfInvoices?: number | null;
  totalInvoiceValue: number;
  taxableValue: number;
  integratedTaxPaid: number;
  centralTaxPaid: number;
  stateUtTaxPaid: number;
}

export interface Gstr2Report {
  period: string;
  b2b?: { summary?: Gstr2Summary | null } | null;
  b2bur?: { summary?: Gstr2Summary | null } | null;
  hsnsum?: { summary?: Gstr2Summary | null } | null;
}

/** Every amount a JSON number or null (`Double` on the server). */
export interface Gstr3bReport {
  period: string;
  legalName?: string | null;
  section31?: Partial<
    Record<
      | 'outwardTaxableValue'
      | 'outwardTaxableIgst'
      | 'outwardTaxableCgst'
      | 'outwardTaxableSgst'
      | 'zeroRatedValue'
      | 'nilExemptValue',
      number | null
    >
  > | null;
  interStateSupplies?: Array<{ placeOfSupply: string }> | null;
  section4?: Partial<
    Record<'itcOtherIgst' | 'itcOtherCgst' | 'itcOtherSgst', number | null>
  > | null;
  section61?: Partial<
    Record<
      | 'igstPayable'
      | 'igstPaidByItc'
      | 'igstPaidByCash'
      | 'cgstPayable'
      | 'cgstPaidByItcIgst'
      | 'cgstPaidByItcCgst'
      | 'cgstPaidByItcSgst'
      | 'cgstPaidByCash'
      | 'sgstPayable'
      | 'sgstPaidByItcIgst'
      | 'sgstPaidByItcCgst'
      | 'sgstPaidByItcSgst'
      | 'sgstPaidByCash'
      | 'cessPayable',
      number | null
    >
  > | null;
}
