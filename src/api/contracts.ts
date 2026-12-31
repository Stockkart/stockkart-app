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
export interface ShopEntitlements {
  planCode: string | null;
  features: string[];
  enforcement: 'OFF' | 'LOG_ONLY' | 'ENFORCE';
  expiresAt: string | null;
}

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
