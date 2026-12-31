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
  // --- wave 7: a cafe dish line (`PurchaseItem`); absent on retail lines ---
  /** Aims a change at this line when two lines share one ref. */
  lineRef?: string | null;
  /** `menu` for a dish, `sku` for a stock lot. */
  sellMode?: 'menu' | 'sku' | string | null;
  menuItemId?: string | null;
  /** Whole plates on the bill; `quantity` can be 0 while a cancellation waits for the kitchen. */
  baseQuantity?: number | null;
  /** What the kitchen has been sent; null until the first ticket. */
  kotSentQuantity?: number | null;
  department?: string | null;
  note?: string | null;
  extras?: Array<{ groupId: string | null; name: string; price: number | null }> | null;
  // --- end wave 7 ---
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
  // --- wave 7: cafe bills ---
  /** The day's token number of a cafe bill ("12"). */
  tokenNo?: string | null;
  /** Table bills: paid from the guest's phone already; then `amountToCollect` is what is left. */
  prepaidAmount?: number | null;
  amountToCollect?: number | null;
  amountToReturn?: number | null;
  // --- end wave 7 ---
}

/** (`CreateQuotationRequest`) Opens a new empty bill. */
export interface CreateBillRequest {
  businessType: string;
  /** wave 7: a cafe table's bill (the server may answer with the table's existing bill). */
  cafeTableId?: string;
}

/**
 * (`AddToCartRequest.CartItem`) `quantity` is a change: +1 adds one, −1 takes one off. A retail
 * line is named by its batch id in `id` (the server answers "ID is required for item" to a
 * `sellableRef` alone outside the cafe; the web's Scan & Sell sends `id` too). A cafe dish line is
 * named by its `sellableRef` only (`menu:<item>[@<portion>][~<group>=<option>…]`), wave 7.
 */
export type CartItemChange =
  | { id: string; quantity: number }
  | { sellableRef: string; quantity: number; lineRef?: string }
  | CartLineEdit;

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
  paymentMethod: TenderMethod;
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

/** `/shops/me/access` with the product-edit part wave 3 reads (`ShopAccess.productSearch`, wave 2). */
export type ShopAccessWithProducts = ShopAccess;
// --- end wave 3 -----------------------------------------------------------------------------

// --- shop access and capabilities: `platform/access`, `platform/session` (`ShopAccessResponse`, `ShopCapabilitiesResponse`) ---

/** (`GET /shops/me/access`) Only the parts the app reads. */
export interface ShopAccess {
  role: string;
  owner: boolean;
  stockCorrection?: { canCreate: boolean; canApprove: boolean } | null;
  modules?: Record<string, boolean> | null;
  // wave 6: team and plan gates
  relationship?: 'OWNER' | 'INVITED' | null;
  canManageAccess?: boolean;
  team?: ShopTeamAccess | null;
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
  /** One entry per item sent, in the same order: the server's amount and GST for that line. */
  lines?: PurchasePreviewLine[] | null;
}

export interface PurchasePreviewLine {
  /** The line's amount before GST. */
  taxable: number;
  ratePct?: number | null;
  /** The line's GST. */
  tax: number;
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

// =====================================================================================
// Phase 2, wave 6: team, plan and profile. Each block names the web type it mirrors; the Java
// DTO is named where the web type is missing or wrong.
// =====================================================================================

// --- team: `core/user/src/model/*` (`ShopAccessResponse.team`, `ShopUserDto`, `UserDto`, `InvitationDto`, `JoinRequestDto`) ---

/** (`ShopAccessResponse.TeamAccessDto`) OWNER / ADMIN / MANAGER get the first three. */
export interface ShopTeamAccess {
  manageInvitations: boolean;
  manageJoinRequests: boolean;
  manageShopUsers: boolean;
  viewMyInvitations: boolean;
}

export type UserRole = 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER' | 'WORKER' | 'SUPER_USER';
/** The roles an invitation can give (`InvitationValidator`). */
export type InviteRole = 'ADMIN' | 'MANAGER' | 'CASHIER';

/**
 * (`GET /shops/{id}/users` → `UserListResponse.data`, Java `UserDto`) The membership role in this
 * shop; `linkedEmployeeCode` only for a WORKER linked to an employee. The web's Shop Users page
 * reads `/users/all` instead, whose `role` is the person's role in their active shop.
 */
export interface ShopMember {
  userId: string;
  name: string | null;
  email: string | null;
  role: UserRole | string | null;
  active: boolean;
  linkedEmployeeCode?: string | null;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';

/** (`InvitationDto`) */
export interface Invitation {
  invitationId: string;
  shopId: string;
  shopName?: string | null;
  inviterUserId?: string | null;
  inviterName?: string | null;
  inviteeUserId?: string | null;
  inviteeEmail: string;
  inviteeName?: string | null;
  role: UserRole | string;
  status: InvitationStatus;
  createdAt: string | null;
  expiresAt: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
}

/** (`SendInvitationRequest`) */
export interface SendInvitationRequest {
  inviteeEmail: string;
  role: InviteRole;
}

/** (`SendInvitationResponse`) */
export interface SendInvitationResponse {
  invitationId: string;
  shopId: string;
  inviteeEmail: string;
  role: string;
  status: InvitationStatus;
  createdAt: string | null;
  expiresAt: string | null;
  message?: string | null;
}

/** (`AcceptInvitationResponse`) Accepting makes that shop the account's active shop. */
export interface AcceptInvitationResponse {
  invitationId: string;
  shopId: string;
  shopName?: string | null;
  userId: string;
  role: string;
  acceptedAt: string | null;
  message?: string | null;
}

export type JoinRequestAction = 'ACCEPT' | 'REJECT';
export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** (`JoinRequestDto`) Approving grants exactly `requestedRole` (an unknown value: CASHIER). */
export interface JoinRequest {
  requestId: string;
  shopId: string;
  shopName?: string | null;
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  requestedRole: string | null;
  status: JoinRequestStatus;
  message?: string | null;
  createdAt: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

/** (`ProcessJoinRequestResponse`) */
export interface ProcessJoinRequestResponse {
  requestId: string;
  shopId: string;
  status: 'APPROVED' | 'REJECTED';
  reviewedAt: string | null;
  message?: string | null;
}

// --- plan: `platform/contracts/src/plan.types.ts`, `core/plan/src/model/types.ts` ---

export type PlanFeature =
  | 'CREDIT_BALANCE'
  | 'ACCOUNTING'
  | 'BARCODE_GENERATOR'
  | 'LOW_STOCK_NOTIFICATION'
  | 'MARKETING'
  | 'SALARY'
  | 'BIOMETRIC_ATTENDANCE'
  | 'ADVANCED_ACCESS_CONTROL'
  | 'SHOP_BRANDING'
  | 'PRIORITY_SUPPORT'
  | 'CAFE_QR_ORDERING'
  | 'CRM_LOYALTY';

/** (`PlanResponse`) Only what the screens read. `arcPrice` is the yearly price charged. */
export interface PlanCard {
  id: string;
  planName: string;
  code?: string | null;
  arcPrice?: number | null;
  listPrice?: number | null;
  price?: number | null;
  bestFor?: string | null;
  badge?: string | null;
  displayOrder?: number | null;
  userLimit?: number | null;
  ocrLimit?: number | null;
  billingLimitLabel?: string | null;
  features?: PlanFeature[] | null;
  selectable?: boolean | null;
}

/** (`PlanOptionResponse`) The server decides each plan's action and whether it can be taken now. */
export interface PlanOption {
  planId: string;
  planCode?: string | null;
  action: 'CURRENT' | 'UPGRADE' | 'BUY';
  actionAvailable: boolean;
  unavailableReason?: string | null;
  availableFrom?: string | null;
}

/** (`UsageResponse`) This month's counters. */
export interface PlanUsage {
  month?: string | null;
  billingAmountUsed?: number | null;
  billCountUsed?: number | null;
  smsUsed?: number | null;
  whatsappUsed?: number | null;
}

/** (`ShopPlanStatusResponse`) Allowed while the plan is expired; no module gate. */
export interface ShopPlanStatus {
  shopId: string;
  planId?: string | null;
  plan?: PlanCard | null;
  planExpiryDate?: string | null;
  trial: boolean;
  trialDays?: number | null;
  trialExpired: boolean;
  planExpired: boolean;
  trialAvailable?: boolean;
  canBuyAddOnsAlone?: boolean;
  currentUsage?: PlanUsage | null;
  billingLimitReached?: boolean;
  billCountLimitReached?: boolean;
  userLimitReached?: boolean;
  planOptions?: PlanOption[] | null;
}

/** (`ShopEntitlementsResponse`) A null limit is unlimited. */
export interface ShopEntitlements {
  planId?: string | null;
  planCode?: string | null;
  source?: 'PLAN' | 'TRIAL' | 'LEGACY_GRANDFATHERED' | null;
  features?: PlanFeature[] | null;
  userLimit?: number | null;
  userCount?: number | null;
  ocrLimit?: number | null;
  ocrUsed?: number | null;
  ocrTopUpRemaining?: number | null;
  seatLimitReached?: boolean;
  ocrLimitReached?: boolean;
  expiresAt?: string | null;
}

/** (`AddOnResponse`) Only `eligible` ones are offered. */
export interface AddOnOption {
  code: string;
  name: string;
  description?: string | null;
  price?: number | null;
  billingType?: 'ANNUAL' | 'ONE_TIME' | null;
  grantType?: 'FEATURE' | 'SEATS' | 'SMS' | 'OCR_CREDITS' | null;
  eligible?: boolean | null;
  ineligibleReason?: string | null;
}

// --- referrals and wallet: `core/plan/src/model/types.ts` (`ReferralSummary`, `ReferralRewards`, `Wallet`) ---

/** (`ReferralSummaryResponse`) `SUPERSEDED` is missing from the web type; it reads as none. */
export interface ReferralSummary {
  referralCode: string | null;
  resolvedReferrals: number;
  pendingReviewReferrals: number;
  referredByStatus?:
    | 'RESOLVED'
    | 'PENDING_REVIEW'
    | 'SELF_REFERRAL'
    | 'DUPLICATE'
    | 'REJECTED'
    | 'SUPERSEDED'
    | null;
}

export type RewardStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'CREDITING'
  | 'CREDITED'
  | 'VOID'
  | 'CLAWED_BACK';

export interface ReferralReward {
  id: string;
  refereeShopName?: string | null;
  planCode?: string | null;
  rewardAmount: number;
  status: RewardStatus;
  holdUntil?: string | null;
  creditedAt?: string | null;
  createdAt?: string | null;
}

/** (`ReferralRewardsResponse`) */
export interface ReferralRewards {
  pendingAmount: number;
  creditedAmount: number;
  rewards: ReferralReward[];
}

export type WalletSource =
  | 'REFERRAL_REWARD'
  | 'ORDER_RESERVATION'
  | 'RESERVATION_RELEASE'
  | 'ORDER_REDEMPTION'
  | 'MANUAL_ADJUSTMENT'
  | 'CLAWBACK'
  | 'ORDER_REFUND';

/** One wallet line: `availableDelta` is signed, `availableAfter` the balance after it. */
export interface WalletEntry {
  source: WalletSource | string;
  sourceId?: string | null;
  availableDelta: number;
  availableAfter: number;
  note?: string | null;
  createdAt: string | null;
}

/** (`WalletResponse`) Entries newest first. */
export interface Wallet {
  availableBalance: number;
  reservedBalance: number;
  outstandingClawback: number;
  entries: WalletEntry[];
}

// --- shop profile: `core/user/src/model/*` (`ShopDetailResponse`, `UpdateShopRequest`, `LocationDto`) ---

export interface ShopLocation {
  primaryAddress: string;
  secondaryAddress?: string | null;
  state: string;
  city: string;
  pin: string;
  country: string;
}

/** (`GET /shops/active-shop`) */
export interface ShopDetail {
  shopId: string;
  name: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  gstinNo?: string | null;
  panNo?: string | null;
  dlNo?: string | null;
  fssai?: string | null;
  tagline?: string | null;
  location?: ShopLocation | null;
  verticalId?: string | null;
  shopType?: 'RETAILER' | 'DISTRIBUTOR' | 'WHOLESALER' | string | null;
  status?: string | null;
  createdAt?: string | null;
}

/** (`PATCH /shops/active-shop`) A field is changed only when sent; `tagline: ""` clears it. */
export interface UpdateShopRequest {
  tagline?: string;
  location?: ShopLocation;
}

// =====================================================================================
// --- wave 2: sales (History, returns, sell estimates, pricing) ---
// Web: `core/product/src/pages/HistoryPage.tsx`, `RefundPage.tsx`, `VendorReturnPage.tsx`,
// `EstimatesPage.tsx`, `core/pricing/src/pages/PricingPage.tsx`, `PriceEditPage.tsx`.
// The `interface X { … }` blocks below that repeat a name from above add fields to it
// (TypeScript merges them), so this wave's changes stay in one block.
// =====================================================================================

/** The PDF layouts the phone asks for; DOT_MATRIX needs the desktop print bridge. */
export type PrinterType = 'NORMAL' | 'THERMAL_3INCH';

/** (`InvoiceSettingsResponse`) Only the default printer is read. */
export interface InvoiceSettings {
  defaultPrinterType?: 'NORMAL' | 'DOT_MATRIX' | 'THERMAL_3INCH' | string | null;
}

/** (`PurchaseStatus`) */
export type SaleStatus = 'CREATED' | 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED' | string;

/** (`PurchaseItem`) One line of a past sale. */
export interface SaleLine {
  inventoryId?: string | null;
  sellableRef?: string | null;
  lineRef?: string | null;
  name: string;
  quantity: number;
  saleUnit?: string | null;
  priceToRetail: number | null;
  maximumRetailPrice: number | null;
  totalAmount: number | null;
}

/** (`PurchaseSummaryDto`) A past sale. The margin fields it also carries are not read. */
export interface SaleSummary {
  purchaseId: string;
  invoiceNo: string | null;
  status: SaleStatus;
  soldAt: string | null;
  paymentMethod: string | null;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  items: SaleLine[];
  subTotal: number | null;
  taxTotal: number | null;
  discountTotal?: number | null;
  grandTotal: number | null;
  billingMode?: 'REGULAR' | 'BASIC' | null;
}

/** (`PurchaseListResponse`) `page` is 1-based. */
export interface SalePage {
  purchases: SaleSummary[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** `GET /purchases/search` filters: days are `yyyy-MM-dd`, both inclusive (India time). */
export interface SaleSearch {
  from?: string;
  to?: string;
  invoiceNo?: string;
  customer?: string;
}

/** (`VendorPurchaseInvoiceSummaryDto`) */
export interface VendorBillSummary {
  id: string;
  vendorId: string | null;
  vendorName: string | null;
  /** `AUTO-…` when `synthetic` (stock added with no vendor bill number). */
  invoiceNo: string | null;
  invoiceDate: string | null;
  invoiceTotal: number | null;
  paymentMethod: string | null;
  paidAmount: number | null;
  lineCount: number | null;
  createdAt: string | null;
  synthetic?: boolean | null;
}

/** `page` is 0-based. */
export interface VendorBillPage {
  invoices: VendorBillSummary[];
  page: { page: number; size: number; totalItems: number; totalPages: number };
}

/** (`VendorPurchaseInvoiceLineDto`) `inventoryId` is the batch id; null on an old bill. */
export interface VendorBillLine {
  lineIndex: number;
  name: string | null;
  barcode: string | null;
  count: number | null;
  costPrice: number | null;
  inventoryId: string | null;
}

/** (`VendorPurchaseInvoiceDetailDto`) */
export interface VendorBill extends VendorBillSummary {
  lineSubTotal: number | null;
  taxTotal: number | null;
  shippingCharge?: number | null;
  otherCharges?: number | null;
  overallDiscount?: number | null;
  roundOff?: number | null;
  lines: VendorBillLine[];
}

/**
 * (`InventoryDetailResponse` from `POST /inventory/by-ids`) The answer has no batch id: its
 * `lotId` is the stock-in lot (the vendor bill's id), shared by every batch of that bill. The
 * client fills `inventoryId` with the batch id it asked for (`shopClient.lotsByIds`).
 */
export interface LotDetail {
  /** Set by the app: the batch id this answer is for. */
  inventoryId: string;
  lotId: string;
  pricingId?: string | null;
  name: string | null;
  barcode?: string | null;
  companyName?: string | null;
  batchNo?: string | null;
  vendorPurchaseInvoiceId?: string | null;
  currentCount: number | null;
  currentBaseCount?: number | null;
  baseUnit?: string | null;
  unitConversions?: { unit?: string | null; factor?: number | null } | null;
  costPrice?: number | null;
  priceToRetail: number | null;
  maximumRetailPrice: number | null;
  sellingPrice?: number | null;
  billingMode?: 'REGULAR' | 'BASIC' | null;
}

/** How a return is paid back; the server puts the whole amount on the one method. */
export type ReturnMethod = 'CASH' | 'ONLINE' | 'CREDIT';

/** (`RefundRequest`) `quantity` is whole selling units; `inventoryId` is the bare batch id. */
export interface CustomerReturnRequest {
  purchaseId: string;
  paymentMethod: TenderMethod;
  reason?: string;
  items: Array<{ inventoryId?: string; sellableRef?: string; lineRef?: string; quantity: number }>;
}

/** (`RefundResponse`) */
export interface CustomerReturnResult {
  refundId: string;
  creditNoteNo: string | null;
  purchaseId: string;
  refundAmount: number;
  totalItemsRefunded: number | null;
  createdAt: string | null;
}

/** (`RefundSummaryDto`) */
export interface CustomerReturn {
  refundId: string;
  creditNoteNo: string | null;
  purchaseId: string;
  invoiceNo: string | null;
  customerName: string | null;
  customerPhone: string | null;
  refundAmount: number;
  totalItemsRefunded: number | null;
  reason: string | null;
  createdAt: string | null;
  refundedItems: Array<{
    inventoryId: string | null;
    sellableRef: string | null;
    lineRef: string | null;
    name: string | null;
    quantity: number | null;
  }>;
}

/** (`RefundListResponse`) `page` is 1-based. */
export interface CustomerReturnPage {
  refunds: CustomerReturn[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** (`VendorPurchaseReturnRequest`) Quantities are in base units. */
export interface VendorReturnRequest {
  vendorPurchaseInvoiceId: string;
  paymentMethod: TenderMethod;
  reason?: string;
  items: Array<{ inventoryId: string; baseQuantityReturned: number }>;
}

/** (`VendorPurchaseReturnResponse`) */
export interface VendorReturnResult {
  returnId: string;
  supplierCreditNoteNo: string | null;
  vendorPurchaseInvoiceId: string;
  returnAmount: number;
  totalLinesReturned: number | null;
  createdAt: string | null;
}

/** (`VendorPurchaseReturnSummaryDto`) */
export interface VendorReturn {
  returnId: string;
  supplierCreditNoteNo: string | null;
  vendorPurchaseInvoiceId: string;
  invoiceNo: string | null;
  vendorName: string | null;
  returnAmount: number;
  totalLinesReturned: number | null;
  reason: string | null;
  createdAt: string | null;
}

/** (`VendorPurchaseReturnListResponse`) `page` is 1-based. */
export interface VendorReturnPage {
  returns: VendorReturn[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** (`EstimateState`) A sell estimate's state (the same four as an entry estimate). */
export type SellEstimateState = 'OPEN' | 'LOCKED' | 'CONVERTED' | 'DISCARDED';

/** (`EstimateSummaryDto`) */
export interface SellEstimate {
  purchaseId: string;
  estimateNo: string | null;
  estimateState: SellEstimateState;
  billingMode: 'REGULAR' | 'BASIC' | null;
  customerName: string | null;
  customerPhone: string | null;
  itemCount: number;
  grandTotal: number | null;
  convertedToPurchaseId: string | null;
  createdAt?: string | null;
  updatedAt: string | null;
}

/** (`EstimateListResponse`) `page` is 0-based. */
export interface SellEstimatePage {
  estimates: SellEstimate[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

/** (`CreateEstimateRequest`) */
export interface CreateSellEstimateRequest {
  businessType: string;
  customerName?: string;
  customerPhone?: string;
}

/** (`ConvertEstimateResponse`) The new bill is an open sale owned by the user who converted. */
export interface ConvertSellEstimateResult {
  estimateId: string;
  estimateNo: string | null;
  salePurchaseId: string;
}

/** (`UpdateInventoryRequest`, the three price fields the phone changes) */
export interface PriceUpdate {
  priceToRetail?: number;
  maximumRetailPrice?: number;
  costPrice?: number;
}

/** (`AddToCartResponse`, adds to `CartResponse` above) An estimate is a cart with these set. */
export interface CartResponse {
  documentType?: 'SALE' | 'ESTIMATE' | string | null;
  estimateState?: SellEstimateState | null;
  estimateNo?: string | null;
  billingMode?: 'REGULAR' | 'BASIC' | null;
}

/** (`InventorySummaryDto`, adds to `InventoryItem` above) */
export interface InventoryItem {
  /** Null on an old batch: its prices are set on the computer. */
  pricingId?: string | null;
  /** What the bill charges (from the default rate); not always the PTR. */
  sellingPrice?: number | null;
}

/** (`ShopAccessResponse.ProductSearchAccessDto`, adds to `ShopAccess` above) */
export interface ShopAccess {
  productSearch?: {
    canView: boolean;
    canEdit: boolean;
    editMode: 'FULL_EDIT' | 'PERMISSION_BASED' | string;
    canEditAll: boolean;
    editableFields: string[];
  } | null;
}

/** (`CreateInventoryCorrectionRequest`, adds to `CreateCorrectionRequest` above) "Count this bill". */
export interface CreateCorrectionRequest {
  vendorPurchaseInvoiceId?: string;
  invoiceNo?: string;
  vendorId?: string;
  vendorName?: string;
}

// ======================================================================================
// --- wave 4: reports and accounting (read-only). Field names copied from the Java DTOs on
// inventory-api `main` (2dffc498); only the fields the phone reads. Money is a JSON number.
// ======================================================================================

// --- plan: `platform/access/src/plan-entitlements.ts` (`ShopEntitlementsResponse`) ---

/** (`GET /plans/shop/entitlements`) The parts wave 4 reads; adds to `ShopEntitlements` (wave 6). */
export interface ShopEntitlements {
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

// ================================================================================================
// --- wave 5: HR for owners ---
// Copied field by field from inventory-api `core/hr/.../rest/dto` (web mirrors in
// `core/hr/src/api/*.api.ts`). Money and day counts are BigDecimal on the server and arrive as JSON
// numbers: the app shows them and never adds them up.

/** (`ShopAccessResponse.HrAccessDto`) The caller's effective HR permissions in this shop. */
export interface ShopAccess {
  hr?: { permissions: HrPermission[]; employeeId: string | null } | null;
}

/** (`HrPermission`) */
export type HrPermission =
  | 'VIEW_ATTENDANCE'
  | 'MARK_ATTENDANCE'
  | 'APPROVE_LEAVE'
  | 'VIEW_EMPLOYEES'
  | 'ADD_EDIT_EMPLOYEES'
  | 'VIEW_SALARIES'
  | 'RUN_PAYROLL'
  | 'RECORD_PAYMENTS'
  | 'MANAGE_ADVANCES'
  | 'MANAGE_SETTINGS'
  | 'SELF_CHECK_IN'
  | 'SEND_NOTICES';

/** (`GET /plans/shop/entitlements`, `PlanController`) Only the parts the app reads. */

export interface HrPageMeta {
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export type HrPaymentMethod = 'CASH' | 'BANK' | 'UPI';
export type PayType = 'MONTHLY' | 'DAILY' | 'ANNUAL';
export type EmployeeStatus = 'ACTIVE' | 'EXITED';

/** (`Employee.Statutory`) */
export interface EmployeeStatutory {
  pfOptOut: boolean | null;
  esiOptOut: boolean | null;
  ptExempt: boolean | null;
  uan: string | null;
  esiNumber: string | null;
}

/** (`EmployeeResponse`) List rows are masked (bank, UPI); the detail is not, for VIEW_SALARIES. */
export interface Employee {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  designation: string | null;
  userId: string | null;
  joinDate: string | null;
  status: EmployeeStatus;
  exitDate: string | null;
  workStart: string | null;
  workEnd: string | null;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  awayAlertsExempt: boolean;
  payType: PayType | null;
  salaryAmount: number | null;
  paymentMethod: HrPaymentMethod | null;
  bankAccountNumber: string | null;
  ifsc: string | null;
  upiId: string | null;
  statutory: EmployeeStatutory | null;
  payHidden: boolean;
  appPaired: boolean | null;
  shiftToday: { id: string; name: string | null } | null;
  hoursSource: 'OWN' | 'SHIFT' | 'SHOP' | null;
  profileRequestedAt: string | null;
  revision: number | null;
}

export interface EmployeesPage {
  items: Employee[];
  page: HrPageMeta;
}

export interface EmployeeListParams {
  q?: string;
  status?: EmployeeStatus | null;
  page?: number;
  size?: number;
}

/** (`SaveEmployeeRequest`) `PUT` replaces the whole record: send every field (see `employeeForm.ts`). */
export interface SaveEmployeeRequest {
  name: string;
  phone: string | null;
  email: string | null;
  designation: string | null;
  code: string | null;
  userId: string | null;
  joinDate: string;
  workStart: string | null;
  workEnd: string | null;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  awayAlertsExempt: boolean | null;
  payType: PayType | null;
  salaryAmount: number | null;
  salaryEffectiveFrom: string | null;
  paymentMethod: HrPaymentMethod | null;
  bankAccountNumber: string | null;
  ifsc: string | null;
  upiId: string | null;
  statutory: EmployeeStatutory | null;
  revision: number | null;
}

/** (`JoinRequestRow`) */
export interface JoinRequestRow {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  photoUrl: string | null;
  requestedAt: string;
  status: 'PENDING' | 'APPROVING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  hasPossibleMatch: boolean;
}

export interface JoinRequestDetail extends JoinRequestRow {
  possibleMatch: {
    employeeId: string;
    code: string;
    name: string;
    status: EmployeeStatus;
    linked: boolean;
  } | null;
}

/** Paging at the top level, unlike the other HR lists. */
export interface JoinRequestsPage {
  items: JoinRequestRow[];
  pendingCount: number;
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface JoinRequestDecision {
  id: string;
  outcome: 'APPROVED_CREATED' | 'APPROVED_LINKED' | 'REJECTED' | 'WITHDRAWN';
  employeeId: string | null;
}

/** (`ProfileChangeRequestResponse`) */
export interface ProfileChange {
  id: string;
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  requested: { name: string | null; phone: string | null } | null;
  before: { name: string | null; phone: string | null } | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  createdAt: string;
  note: string | null;
}

// attendance: `AttendanceRowResponse`, `SaveAttendanceDaysRequest`

export type DayStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'LEAVE'
  | 'WEEK_OFF'
  | 'HOLIDAY'
  | 'UNMARKED'
  | 'NOT_EMPLOYED';
export type SaveDayStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'WEEK_OFF' | 'HOLIDAY' | 'UNMARKED';
export type ManualMarkReason =
  | 'FORGOT_PHONE'
  | 'PHONE_NOT_WORKING'
  | 'NO_NETWORK'
  | 'BIOMETRIC_NOT_WORKING'
  | 'OTHER';

/** One IN→OUT pair (`AttendanceSession`); `out` is missing while the person is still in. */
export interface AttendanceSession {
  in: string;
  out?: string | null;
}

export interface AttendanceRow {
  employeeId: string;
  code: string;
  name: string;
  designation: string | null;
  date: string;
  status: DayStatus;
  source: 'EMPLOYMENT' | 'LEAVE' | 'MARK' | 'HOLIDAY' | 'WEEK_OFF' | 'NONE';
  halfDayLeave: boolean;
  otherHalf: DayStatus | null;
  leaveRequestId: string | null;
  late: boolean;
  lateFromBreak: boolean;
  inTime: string | null;
  outTime: string | null;
  sessions: AttendanceSession[] | null;
  nextMorningBefore: string | null;
  workedMinutes: number | null;
  autoHalfDay: boolean;
  note: string | null;
  locked: boolean;
  markSource: 'MANUAL' | 'BULK_PRESENT' | 'SELF_CHECK_IN' | 'BIOMETRIC_APP' | 'REQUEST' | null;
  missingCheckOut: boolean;
  punchSessions: AttendanceSession[] | null;
  flags: string[] | null;
  markReasonRequired: boolean;
  noPunchYet: boolean;
  awaySessions: { from: string; to: string | null }[] | null;
}

export interface DailyRegister {
  date: string;
  locked: boolean;
  rows: AttendanceRow[];
}

export interface SaveDayRow {
  employeeId: string;
  date: string;
  status: SaveDayStatus;
  note?: string | null;
  reason?: ManualMarkReason | null;
  reasonText?: string | null;
  sessions?: AttendanceSession[] | null;
}

export interface MarkUnmarkedPresentRequest {
  dates: string[];
  employeeIds?: string[] | null;
  reason?: ManualMarkReason | null;
  reasonText?: string | null;
}

/** (`AttendanceRequestResponse`) A worker's "I was there" request. */
export interface AttendanceRequest {
  id: string;
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  reason: 'NO_INTERNET' | 'PHONE_NOT_WORKING' | 'FORGOT' | 'OTHER';
  note: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  createdAt: string;
  sessions: AttendanceSession[] | null;
}

export interface AttendanceRequestsPage {
  items: AttendanceRequest[];
  page: number;
  size: number;
  totalItems: number;
  /** The shop-wide waiting count. */
  pending: number;
}

// leave: `LeaveRequestResponse`, `LeavePreviewResponse`, `LeaveBalanceResponse`, `LeaveTypeResponse`

export type LeaveRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'CANCEL_REQUESTED';
/** approve|reject|cancel → `/{id}/<d>`; approve-cancel → `/{id}/cancel/approve`; keep → `/{id}/cancel/keep`. */
export type LeaveDecision = 'approve' | 'reject' | 'cancel' | 'approve-cancel' | 'keep';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  leaveTypeId: string;
  leaveTypeName: string | null;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason: string | null;
  status: LeaveRequestStatus;
  origin: 'SELF_SERVICE' | 'RECORDED';
  leaveYear: string;
  createdAt: string;
  cancelRequestedAt: string | null;
  cancelReason: string | null;
}

export interface LeaveRequestsPage {
  items: LeaveRequest[];
  page: HrPageMeta;
}

export interface LeavePreview {
  days: number;
  paid: boolean;
  available: number | null;
  exceedsBalance: boolean;
  leaveYear: string;
  maxConsecutiveDays: number | null;
  consecutiveDays: number | null;
  blocked: boolean;
  blockedCode: string | null;
  blockedMessage: string | null;
}

/** (`RecordLeaveRequest`) The POST body says `fromDate`/`toDate`; the preview query says `from`/`to`. */
export interface RecordLeaveRequest {
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  halfDay?: boolean | null;
  reason?: string | null;
}

export interface LeaveBalanceRow {
  employeeId: string;
  code: string;
  name: string;
  leaveYear: string;
  balances: {
    leaveTypeId: string;
    leaveTypeName: string;
    paid: boolean;
    quota: number | null;
    used: number;
    available: number | null;
  }[];
}

export type LeaveJoinRule = 'FULL' | 'MONTHLY' | 'QUARTERLY' | 'DAILY';

export interface LeaveType {
  id: string;
  name: string;
  paid: boolean | null;
  yearlyQuotaDays: number | null;
  joinRule: LeaveJoinRule | null;
  maxConsecutiveDays: number | null;
  active: boolean | null;
  systemDefault: 'CASUAL' | 'SICK' | 'UNPAID' | null;
}

/** (`SaveLeaveTypeRequest`) `PUT` is a full update: a null quota or limit clears it. */
export interface SaveLeaveTypeRequest {
  name: string;
  paid: boolean;
  yearlyQuotaDays: number | null;
  joinRule?: LeaveJoinRule | null;
  maxConsecutiveDays: number | null;
  active?: boolean | null;
}

// payroll: `PayrollRunResponse`, `PayrollLineResponse`, `RecordSalaryPaymentsRequest`

export type PayrollRunStatus = 'DRAFT' | 'FINALISING' | 'FINALISED' | 'REOPENING';
export type SalaryPaymentStatus = 'PENDING' | 'PAYING' | 'PAID' | 'UNDOING';

export interface PayrollRunTotals {
  gross: number | null;
  deductions: number | null;
  advanceRecovered: number | null;
  rounding: number | null;
  net: number | null;
  employeeCount: number | null;
}

export interface PayrollLine {
  id: string;
  runId: string;
  employeeId: string;
  period: string;
  fromDate: string;
  toDate: string;
  employeeSnapshot: {
    name: string | null;
    code: string | null;
    designation: string | null;
  } | null;
  dayCounts: {
    present: number | null;
    halfDays: number | null;
    paidLeave: number | null;
    unpaidLeave: number | null;
    absent: number | null;
    weekOff: number | null;
    holiday: number | null;
    paidDays: number | null;
  } | null;
  earnings: { kind: string; label: string | null; amount: number }[] | null;
  deductions: { kind: string; label: string | null; amount: number }[] | null;
  advanceOutstandingAfter: number | null;
  gross: number;
  totalDeductions: number;
  rounding: number;
  net: number;
  paymentStatus: SalaryPaymentStatus;
  paidAt: string | null;
  paymentMethod: HrPaymentMethod | null;
  paymentReference: string | null;
  warnings: string[] | null;
}

export interface PayrollRun {
  id: string;
  period: string;
  fromDate: string;
  toDate: string;
  status: PayrollRunStatus;
  revision: number;
  totals: PayrollRunTotals | null;
  finalisedAt: string | null;
  /** Null in the list of runs. */
  lines: PayrollLine[] | null;
}

export interface PaySalariesRequest {
  lineIds: string[];
  all?: boolean | null;
  date: string;
  method: HrPaymentMethod;
  reference?: string | null;
}

export interface SalaryPaymentsResult {
  paymentBatchId: string | null;
  journalEntryId: string | null;
  paid: number;
  lines: {
    lineId: string;
    status: 'PAID' | 'ALREADY_PAID' | 'IN_PROGRESS' | 'NOT_FOUND';
    error: string | null;
  }[];
}

// advances: `AdvanceResponse`, `RecordAdvanceRequest`

export interface Advance {
  id: string;
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  date: string;
  amount: number;
  monthlyDeduction: number;
  paidBy: HrPaymentMethod;
  note: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  /** Recovered in finalised payrolls (the server's count). */
  recovered: number;
  outstanding: number;
  journalPosted: boolean;
  createdAt: string | null;
}

export interface GiveAdvanceRequest {
  employeeId: string;
  date: string;
  amount: number;
  monthlyDeduction: number;
  paidBy: HrPaymentMethod;
  note?: string | null;
}

// notices: `NoticeResponse`, `CreateNoticeRequest`

export type NoticeAudience = 'EVERYONE' | 'CHOSEN';

export interface NoticeRecipient {
  employeeId: string;
  code: string | null;
  name: string | null;
  designation: string | null;
  read: boolean;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  important: boolean;
  audience: NoticeAudience;
  status: 'ACTIVE' | 'WITHDRAWN';
  sentByName: string | null;
  createdAt: string;
  recipientCount: number;
  readCount: number;
  recipients: NoticeRecipient[] | null;
}

export interface NoticesPage {
  items: Notice[];
  page: number;
  size: number;
  totalItems: number;
}

export interface CreateNoticeRequest {
  title: string;
  body: string;
  important: boolean;
  audience: NoticeAudience;
  employeeIds?: string[];
}

// settings: `HrSettingsResponse` (read-only subset), `HolidayResponse`

export interface HrSettings {
  saved: boolean;
  currentWeeklyOffDays: string[] | null;
  currentSalaryPeriod: string | null;
  workStart: string | null;
  workEnd: string | null;
  graceMinutes: number | null;
  payCycleStartDay: number | null;
  /** `JANUARY` … `DECEMBER` (`LeaveYearStartMonth`). */
  leaveYearStartMonth: string | null;
  statutory: {
    pfEnabled: boolean | null;
    esiEnabled: boolean | null;
    ptEnabled: boolean | null;
  } | null;
  shifts: { id: string; name: string | null; activeEmployees: number }[] | null;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  year: number | null;
}

export interface SaveHolidayRequest {
  date: string;
  name: string;
}
// --- end wave 5 ---

// --- parity: sales ---
// Selling, sell estimates, returns and pricing brought level with the web. Field names copied
// from inventory-api `main` (DTOs named on each block); only what the phone reads or sends.

/** `platform/contracts` `PaymentMethod`, the three two-way ones (`core/product/src/ui/paymentMethod.ts`). */
export type SplitPaymentMethod = 'CASH_ONLINE' | 'ONLINE_CREDIT' | 'CREDIT_CASH';
/** Every method `PUT /cart/status`, `POST /refund` and `POST /vendor-purchase-returns` take. */
export type TenderMethod = PaymentMethod | SplitPaymentMethod;

/** (`PaymentSplit`) What each way of paying carries; the three add up to the amount due. */
export interface PaymentAmounts {
  cashAmount: number;
  onlineAmount: number;
  creditAmount: number;
}

/** (`UpdatePurchaseStatusRequest`, adds to the request above) */
export interface UpdateBillStatusRequest {
  /** Older servers: what was paid now on a bill with credit. */
  creditPaidAmount?: number;
  /** Cash the customer handed over, when more than the cash due; the server works out the change. */
  cashReceived?: number;
}

/** (`RefundRequest` / `VendorPurchaseReturnRequest`, add to the requests above) */
export interface CustomerReturnRequest {
  cashAmount?: number;
  onlineAmount?: number;
  creditAmount?: number;
}
export interface VendorReturnRequest {
  cashAmount?: number;
  onlineAmount?: number;
  creditAmount?: number;
}

/** (`SchemeType`) "2 free on 10" or "10% extra free". */
export type SchemeType = 'FIXED_UNITS' | 'PERCENTAGE';

/**
 * (`AddToCartRequest.CartItem` without a quantity) Changes one stock line's price, discount, free
 * items or rate. The web's Scan & Sell sends the batch id, the line's unit and the price each time.
 */
export interface CartLineEdit {
  id: string;
  unit?: string;
  quantity?: number;
  priceToRetail?: number;
  /** 0 to 100. */
  saleAdditionalDiscount?: number;
  schemeType?: SchemeType;
  schemePayFor?: number;
  schemeFree?: number;
  schemePercentage?: number;
  /** A batch rate by name: the server puts its price, discount and free items on the line. */
  rateName?: string;
}

/** (`PurchaseItem`, adds to `CartLine` above) */
export interface CartLine {
  hsn?: string | null;
  billingMode?: 'REGULAR' | 'BASIC' | null;
  unitFactor?: number | null;
  /** The line's own extra discount, percent. */
  saleAdditionalDiscount?: number | null;
  schemeType?: SchemeType | null;
  schemePayFor?: number | null;
  schemeFree?: number | null;
  schemePercentage?: number | null;
  appliedRateName?: string | null;
}

/** (`AddToCartResponse` / `CheckoutResponse`, adds to `CartResponse` above) */
export interface CartResponse {
  saleAdditionalDiscountTotal?: number | null;
  deliveryCharge?: number | null;
  otherCharges?: number | null;
  chargesTax?: number | null;
  customerGstin?: string | null;
  customerAddress?: string | null;
  /** A bill made from an estimate names it. */
  sourceEstimateId?: string | null;
  cashAmount?: number | null;
  onlineAmount?: number | null;
  creditAmount?: number | null;
  cashReceived?: number | null;
  changeReturned?: number | null;
}

/** (`AddToCartRequest`, adds to the request above) */
export interface AddToCartRequest {
  customerGstin?: string;
  customerAddress?: string;
}

/** (`UpdateCartChargesRequest`) A field left out keeps what the bill has; 0 removes the charge. */
export interface BillChargesRequest {
  purchaseId: string;
  deliveryCharge?: number;
  otherCharges?: number;
}

/** (`QuotationSummary` of `GET /cart/quotations`) An open bill of this user. */
export interface OpenBillSummary {
  purchaseId: string;
  status: BillStatus;
  customerName: string | null;
  customerPhone: string | null;
  tokenNo?: string | null;
  itemCount: number;
  grandTotal: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  tableBill?: boolean | null;
}

/** (`InventoryDetailResponse`, adds to `LotDetail` above) */
export interface LotDetail {
  /** `ESTIMATE_ONLY`: stock taken in without a vendor's GST bill; it can never go on a GST bill. */
  sellRestriction?: 'ANY' | 'ESTIMATE_ONLY' | string | null;
  productId?: string | null;
  hsn?: string | null;
  sgst?: string | null;
  cgst?: string | null;
  saleAdditionalDiscount?: number | null;
  defaultRate?: string | null;
  rates?: PricingRate[] | null;
}

/** (`InventorySummaryDto`, adds to `InventoryItem` above) */
export interface InventoryItem {
  billingMode?: 'REGULAR' | 'BASIC' | null;
  sellRestriction?: 'ANY' | 'ESTIMATE_ONLY' | string | null;
  productId?: string | null;
  saleAdditionalDiscount?: number | null;
}

/** (`RateDto`) A named price of a batch. `base` is set on a rate made by a rate rule. */
export interface PricingRate {
  name: string;
  price: number;
  base?: string | null;
  discountPercent?: number | null;
  manual?: boolean | null;
  /** The rule's terms in words ("PTR 100.00 − 8% · 10+1"); null on a hand-typed rate. */
  termsText?: string | null;
}

/** (`PricingResponse`) */
export interface Pricing {
  id: string;
  maximumRetailPrice: number | null;
  costPrice?: number | null;
  priceToRetail: number | null;
  rates: PricingRate[] | null;
  /** `priceToRetail`, `maximumRetailPrice`, `costPrice` or a rate's name. */
  defaultRate: string | null;
  /** What a bill charges. */
  sellingPrice: number | null;
  saleAdditionalDiscount?: number | null;
  sgst?: string | null;
  cgst?: string | null;
  warnings?: Array<{ name: string; reason: string }> | null;
  defaultRateOptions?: string[] | null;
}

/** (`UpdateDefaultPriceRequest`) The full rate list and / or the default rate. */
export interface PricingPatch {
  rates?: PricingRate[];
  defaultRate?: string;
}

/** (`UpdateInventoryRequest`, adds to `PriceUpdate` above) GST and the sale discount of a batch. */
export interface PriceUpdate {
  sgst?: string;
  cgst?: string;
  saleAdditionalDiscount?: number;
  /** `['saleAdditionalDiscount']` empties the sale discount. */
  clearFields?: string[];
}

/** (`VendorPurchaseInvoiceDetailDto`, adds to `VendorBill` above) */
export interface VendorBill {
  chargesTax?: number | null;
  amendedAt?: string | null;
  amendmentReason?: string | null;
}

/** (`AmendVendorPurchaseInvoiceRequest`) Header corrections; a field left out stays as it is. */
export interface AmendVendorBillRequest {
  shippingCharge?: number;
  otherCharges?: number;
  overallDiscount?: number;
  roundOff?: number;
  /** Required by the server. */
  reason: string;
}

/** (`InvoiceHeaderFiguresDto`) */
export interface VendorBillFigures {
  lineSubTotal: number | null;
  taxTotal: number | null;
  shippingCharge: number | null;
  otherCharges: number | null;
  chargesTax?: number | null;
  overallDiscount: number | null;
  roundOff: number | null;
  invoiceTotal: number | null;
}

/** (`AmendInvoicePreviewResponse`) What a correction would change, worked out without saving. */
export interface AmendVendorBillPreview {
  saved: VendorBillFigures;
  corrected: VendorBillFigures;
  changedFields: string[];
  journalReposted?: boolean;
}
// --- end parity: sales ---
// --- parity: search and products ---
/**
 * (`InventoryDetailResponse`, adds to `InventoryItem` above) What the desktop's product details
 * show: counts, alert level, pack, dates, supplier. Search types live in `searchCalls.ts`.
 */
export interface InventoryItem {
  productId?: string | null;
  description?: string | null;
  /** Units ever received / sold from this batch, in the unit stock is shown in. */
  receivedCount?: number | null;
  soldCount?: number | null;
  /** The low-stock alert level; null when none is set. */
  thresholdCount?: number | null;
  unitsPerPack?: number | null;
  unitConversions?: { unit?: string | null; factor?: number | null } | null;
  purchaseDate?: string | null;
  createdAt?: string | null;
  vendorId?: string | null;
  billingMode?: 'REGULAR' | 'BASIC' | null;
  saleAdditionalDiscount?: number | null;
}
// --- end parity: search and products ---
// --- parity: setup ---
/** (`DashboardResponse.ProductInsights`) The web dashboard's product numbers. */
export interface DashboardResponse {
  productInsights?: {
    totalUniqueProducts?: number | null;
    productsAddedToday?: number | null;
    productsAddedThisWeek?: number | null;
    productsAddedThisMonth?: number | null;
    outOfStockItems?: number | null;
  } | null;
}
// --- end parity: setup ---
