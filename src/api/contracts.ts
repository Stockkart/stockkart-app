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

// --- wave 3: contacts and reminders ---------------------------------------------------------
// Customers and vendors: `core/user/src/model/party.types.ts` (`CustomerDto`, `VendorDto`,
// `Create/UpdateCustomerRequest`, `UpdateVendorRequest`, `PostalAddress`). Reminders:
// `core/reminders/src/model/types.ts`, with the server's real field names (the details list has
// `id` / `endDate`, the write answers `reminderId` / `expiryDate`). Low stock: `InventorySummaryDto`.

export type CustomerPartyType = 'CONSUMER' | 'RETAILER' | 'DISTRIBUTOR' | 'WHOLESALER';

/** (`PostalAddress`) `stateCode` is the 2-digit GST state code. */
export interface PostalAddress {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  district?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
}

/** (`CustomerDto`) The whole customer. `pan` is typed; `panNo` is worked out from the GSTIN. */
export interface CustomerFull extends Customer {
  email?: string | null;
  address?: string | null;
  postalAddress?: PostalAddress | null;
  gstin?: string | null;
  gstinStatus?: string | null;
  dlNo?: string | null;
  pan?: string | null;
  panNo?: string | null;
  partyType?: CustomerPartyType | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CustomerFullList {
  data: CustomerFull[];
  page: number;
  limit: number;
  /** Counts the hidden general customer too (no `q`), so a page can come back short. */
  total: number;
  totalPages: number;
}

/**
 * (`CreateCustomerRequest` / `UpdateCustomerRequest`) On update a missing field stays as it is and
 * a blank one is cleared, the name included: never send a blank name.
 */
export interface CustomerInput {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  postalAddress?: PostalAddress;
  gstin?: string;
  dlNo?: string;
  pan?: string;
  partyType?: CustomerPartyType;
}

/** (`VendorDto`) `businessType` is free text (a custom type comes back upper-cased). */
export interface VendorFull extends Vendor {
  address?: string | null;
  postalAddress?: PostalAddress | null;
  dlNo?: string | null;
  businessType?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface VendorFullList {
  data: VendorFull[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** (`UpdateVendorRequest`) A blank name is ignored; a blank text field is cleared. */
export interface VendorInput {
  name?: string;
  contactPhone?: string;
  contactEmail?: string;
  companyName?: string;
  address?: string;
  postalAddress?: PostalAddress;
  gstinUin?: string;
  dlNo?: string;
  businessType?: string;
}

export type ReminderStatus = 'PENDING' | 'SENT' | 'SNOOZED' | 'COMPLETED' | 'CANCELLED';
export type ReminderType = 'EXPIRY' | 'CUSTOM';

/** (`InventorySummary` inside a reminder) The product a reminder is about. */
export interface ReminderProduct {
  id?: string | null;
  lotId?: string | null;
  name?: string | null;
  companyName?: string | null;
  location?: string | null;
  batchNo?: string | null;
}

/** (`ReminderDetailListResponse`) One reminder as the list and `/{id}/details` send it. */
export interface ReminderRow {
  id: string;
  reminderAt: string;
  endDate?: string | null;
  notes?: string | null;
  status: ReminderStatus;
  type?: ReminderType | null;
  inventory?: ReminderProduct | null;
}

/** (`ReminderDetailListWrapper`) Sorted by `reminderAt`, every status together. */
export interface ReminderPage {
  data: ReminderRow[];
  meta: { page: number; size: number; totalItems: number; totalPages: number };
}

/** (`ReminderResponse`) What create and update answer. */
export interface ReminderWritten {
  reminderId: string;
  reminderAt: string;
  expiryDate?: string | null;
  notes?: string | null;
  status: ReminderStatus;
  type?: ReminderType | null;
}

/** (`CreateReminderRequest`) Instants are full ISO strings with a zone. Always `CUSTOM`. */
export interface CreateReminderRequest {
  reminderAt: string;
  endDate?: string;
  notes?: string;
  type: 'CUSTOM';
}

/** (`UpdateReminderRequest`) A null field is left alone, so an end date cannot be cleared. */
export interface UpdateReminderRequest {
  reminderAt?: string;
  endDate?: string;
  notes?: string;
  status: 'PENDING' | 'COMPLETED';
}

/** (`ReminderExpiryBucketsResponse`) */
export interface ExpiryBuckets {
  expired: number;
  expiringWithin7Days: number;
  expiringWithinSoonDays: number;
  /** Within 7 days plus within `expiringSoonDays`. */
  expiringSoonTotal: number;
  expiringSoonDays: number;
}

/** (`InventorySummaryDto` from `/inventory/low-stock`) `thresholdCount` is always filled. */
export interface LowStockItem {
  id: string;
  lotId?: string | null;
  name?: string | null;
  barcode?: string | null;
  companyName?: string | null;
  currentCount?: number | null;
  currentBaseCount?: number | null;
  baseUnit?: string | null;
  thresholdCount: number;
}

/** `totalItems` / `totalPages` count every lot of the shop, not the low ones. */
export interface LowStockPage {
  data: LowStockItem[];
  page: { page: number; size: number; totalItems: number; totalPages: number };
}

/** (`ShopAccessResponse.ProductSearchAccessDto`) Who may change product fields. */
export interface ProductSearchAccess {
  canView: boolean;
  canEdit: boolean;
  editMode?: 'FULL_EDIT' | 'PERMISSION_BASED' | null;
  editableFields?: string[] | null;
}

/** `/shops/me/access` with the product-edit part wave 3 reads. */
export type ShopAccessWithProducts = ShopAccess & { productSearch?: ProductSearchAccess | null };
// --- end wave 3 -----------------------------------------------------------------------------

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
