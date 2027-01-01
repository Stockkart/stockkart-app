/**
 * Every inventory-api call the app makes, in one place. Signed-in calls carry
 * `Authorization: Bearer <token>` and `X-Shop-Id: <shop>` (the web sends the same two headers,
 * `platform/api-client/src/lib/client.ts`). A 401 on a signed-in call means the session is over:
 * `onSessionEnded` runs once per call and the error is still thrown, so the screen stops loading.
 *
 * Pure apart from the injected transport: no Expo or React Native import.
 */
import type { PackagingUnit } from '@stockkart/shop-rules';

import type {
  CreateReminderRequest,
  CustomerFull,
  CustomerFullList,
  CustomerInput,
  ExpiryBuckets,
  LowStockPage,
  ReminderPage,
  ReminderRow,
  ReminderWritten,
  UpdateReminderRequest,
  VendorFull,
  VendorFullList,
  VendorInput,
} from './contracts';
import type {
  AddToCartRequest,
  BarcodeItem,
  BarcodeStatus,
  BulkStockRequest,
  BulkStockResponse,
  Correction,
  CorrectionList,
  CreateCorrectionRequest,
  CreateVendorRequest,
  EntryEstimate,
  EntryEstimateList,
  EstimateState,
  HsnGstRates,
  LastInventory,
  ParsedBill,
  ProductSuggestion,
  PurchasePreview,
  PurchasePreviewRequest,
  RestockResponse,
  ShopAccess,
  ShopCapabilities,
  ShopSchemaFull,
  UpsertEntryEstimate,
  Vendor,
  CartResponse,
  CreateBillRequest,
  CreateSettlementRequest,
  CreditAccount,
  CreditEntriesPage,
  CreditEntry,
  CustomerListResponse,
  DashboardResponse,
  InventoryItem,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  SearchRequest,
  SearchResponse,
  SearchSurface,
  ShopMembership,
  ShopSchema,
  UpdateBillStatusRequest,
  UserShopListResponse,
  // wave 2: sales
  ConvertSellEstimateResult,
  CreateSellEstimateRequest,
  CustomerReturnPage,
  CustomerReturnRequest,
  CustomerReturnResult,
  InvoiceSettings,
  LotDetail,
  PriceUpdate,
  PrinterType,
  SalePage,
  SaleSearch,
  SellEstimatePage,
  SellEstimateState,
  VendorBill,
  VendorBillPage,
  VendorReturnPage,
  VendorReturnRequest,
  VendorReturnResult,
} from './contracts';
import { createTeamPlanCalls, type TeamPlanCalls } from './teamPlanCalls';
// --- parity: sales ---
import { createSalesCalls, type SalesCalls } from './salesCalls';
// --- end parity: sales ---
import { type HttpMethod, isNotAuthenticated, isServerRefusal, type Transport } from './transport';
import type {
  Advance,
  AnalyticsPeriodQuery,
  AttendanceRequest,
  AttendanceRequestsPage,
  AttendanceRow,
  CreateNoticeRequest,
  CustomerAnalytics,
  DailyRegister,
  Employee,
  EmployeeListParams,
  EmployeesPage,
  GiveAdvanceRequest,
  Gstr1Report,
  Gstr2Report,
  Gstr3bReport,
  Holiday,
  HrSettings,
  InventoryAnalytics,
  JoinRequestDecision,
  JoinRequestDetail,
  JoinRequestsPage,
  JournalEntriesPage,
  JournalEntry,
  JournalSource,
  LeaveBalanceRow,
  LeaveDecision,
  LeavePreview,
  LeaveRequest,
  LeaveRequestsPage,
  LeaveRequestStatus,
  LeaveType,
  LedgerPage,
  MarkUnmarkedPresentRequest,
  MisFileKind,
  MisMoneyQuery,
  MisMoneyReport,
  MisReport,
  MisSalesQuery,
  MisSalesReport,
  MisStockQuery,
  MisStockReport,
  Notice,
  NoticeRecipient,
  NoticesPage,
  PayrollLine,
  PayrollRun,
  PaySalariesRequest,
  ProductAnalytics,
  ProfileChange,
  ProfitAnalytics,
  RecordLeaveRequest,
  SalaryPaymentsResult,
  SalesAnalytics,
  SaveDayRow,
  SaveEmployeeRequest,
  SaveHolidayRequest,
  SaveLeaveTypeRequest,
  ShopEntitlements,
  TrialBalance,
  VendorAnalytics,
} from './contracts';
import type { GstFileKind } from '../lib/reportFiles';
import { type CafeClient, cafeClientMethods } from './cafeClient';
// --- parity: search and products ---
import { createSearchCalls, type SearchCalls } from './searchCalls';
// --- end parity: search and products ---
// --- parity: setup ---
import { createSetupCalls, type SetupCalls } from './setupCalls';
// --- end parity: setup ---
// --- parity: reports ---
import { createReportsCalls, type ReportsCalls } from './reportsCalls';
// --- end parity: reports ---
// --- parity: staff ---
import { staffParityCalls, type StaffParityCalls } from './staffParityCalls';
// --- end parity: staff ---

export interface ShopClientDeps {
  transport: Transport;
  /** `https://…/api/v1`, no trailing slash. */
  baseUrl: string;
  /** The stored token, or null when signed out. */
  token(): string | null;
  /** The shop the user is working in, or null before one is picked. */
  shopId(): string | null;
  /** A signed-in call got 401: the token is no longer valid. */
  onSessionEnded(): void;
  /** A call got the plan-expired 402 (no `data.code`): the app offers My Plan (wave 6). */
  onPlanExpired?(): void;
}

/** The plan-expired refusal: 402 without a code (`FEATURE_NOT_IN_PLAN` and the rest carry one). */
export function isPlanExpiredRefusal(error: unknown): boolean {
  return isServerRefusal(error) && error.status === 402 && error.code === undefined;
}

/** One search page. The web's Scan & Sell asks for 20 at a time. */
export const SEARCH_PAGE_SIZE = 20;

/** wave 7: the cafe calls live in `cafeClient.ts`. */
export interface ShopClient extends TeamPlanCalls, CafeClient, SalesCalls, SearchCalls, SetupCalls {
  login(request: LoginRequest): Promise<LoginResponse>;
  logout(request: LogoutRequest): Promise<void>;
  myShops(): Promise<ShopMembership[]>;
  setActiveShop(shopId: string): Promise<void>;
  shopSchema(): Promise<ShopSchema>;
  dashboard(): Promise<DashboardResponse>;
  search(text: string, surface: SearchSurface, page?: number): Promise<SearchResponse>;
  inventoryItem(id: string): Promise<InventoryItem>;
  createBill(request: CreateBillRequest): Promise<CartResponse>;
  bill(purchaseId: string): Promise<CartResponse>;
  changeBill(request: AddToCartRequest): Promise<CartResponse>;
  setBillStatus(request: UpdateBillStatusRequest): Promise<CartResponse>;
  discardBill(purchaseId: string): Promise<void>;
  /**
   * The invoice PDF's address and the headers a download must send. Without `printer` the server
   * uses the shop's default layout (which can be the dot-matrix one).
   */
  invoicePdf(purchaseId: string, printer?: PrinterType): PdfSource;
  customers(query: string): Promise<CustomerListResponse>;
  creditAccounts(): Promise<CreditAccount[]>;
  creditEntries(accountId: string, page?: number, size?: number): Promise<CreditEntriesPage>;
  recordSettlement(request: CreateSettlementRequest): Promise<CreditEntry>;

  // --- wave 3: contacts and reminders ---
  /** `GET /customers` one page; `q` has regex characters taken out. */
  customerList(query: string, page?: number, limit?: number): Promise<CustomerFullList>;
  createCustomer(body: CustomerInput): Promise<CustomerFull>;
  updateCustomer(customerId: string, body: CustomerInput): Promise<CustomerFull>;
  /** `GET /vendors` one page; `q` has regex characters taken out. */
  vendorList(query: string, page?: number, limit?: number): Promise<VendorFullList>;
  vendorFull(vendorId: string): Promise<VendorFull>;
  updateVendor(vendorId: string, body: VendorInput): Promise<VendorFull>;
  reminders(page?: number, size?: number): Promise<ReminderPage>;
  reminder(id: string): Promise<ReminderRow>;
  createReminder(body: CreateReminderRequest): Promise<ReminderWritten>;
  updateReminder(id: string, body: UpdateReminderRequest): Promise<ReminderWritten>;
  deleteReminder(id: string): Promise<number>;
  expiryBuckets(expiringSoonDays?: number): Promise<ExpiryBuckets>;
  lowStock(page?: number, size?: number): Promise<LowStockPage>;
  setThreshold(inventoryId: string, thresholdCount: number): Promise<InventoryItem>;
  // --- end wave 3 ---

  // --- wave 1: stock ---
  shopAccess(): Promise<ShopAccess>;
  shopCapabilities(): Promise<ShopCapabilities>;
  shopSchemaFull(): Promise<ShopSchemaFull>;
  packagingUnits(): Promise<PackagingUnit[]>;
  hsnGstRates(hsn: string): Promise<HsnGstRates>;
  searchVendors(query: string): Promise<Vendor[]>;
  vendor(vendorId: string): Promise<Vendor>;
  createVendor(request: CreateVendorRequest): Promise<Vendor>;
  suggestProducts(query: string): Promise<ProductSuggestion[]>;
  productsByBarcode(code: string): Promise<ProductSuggestion[]>;
  lastInventory(productId: string): Promise<LastInventory | null>;
  previewPurchase(request: PurchasePreviewRequest): Promise<PurchasePreview>;
  addStock(request: BulkStockRequest): Promise<BulkStockResponse>;
  /** Bill photos (JPEG files already on the phone, each under 2 MB). */
  parseBillPhotos(photos: Array<{ uri: string; name: string }>): Promise<ParsedBill>;
  entryEstimates(state: EstimateState | null, page?: number): Promise<EntryEstimateList>;
  entryEstimate(id: string): Promise<EntryEstimate>;
  saveEntryEstimate(id: string | null, body: UpsertEntryEstimate): Promise<EntryEstimate>;
  lockEntryEstimate(id: string): Promise<EntryEstimate>;
  discardEntryEstimate(id: string): Promise<void>;
  markEntryEstimateConverted(id: string, vendorPurchaseInvoiceId: string): Promise<EntryEstimate>;
  corrections(status: 'PENDING' | null, size?: number): Promise<CorrectionList>;
  createCorrection(request: CreateCorrectionRequest): Promise<Correction>;
  approveCorrectionLine(correctionId: string, lineId: string): Promise<Correction>;
  rejectCorrectionLine(correctionId: string, lineId: string, reason?: string): Promise<Correction>;
  barcodes(filter: {
    source: 'GENERATED' | 'EXISTING';
    status?: BarcodeStatus | null;
    query?: string;
  }): Promise<BarcodeItem[]>;
  generateBarcodes(count: number, batchId?: string): Promise<BarcodeItem[]>;
  attachBarcode(code: string, productId: string): Promise<BarcodeItem>;
  deleteBarcodes(codes: string[]): Promise<{ deleted: number; skipped: number }>;
  requestBarcodeDelete(codes: string[]): Promise<{ requested: number }>;
  rejectBarcodeDelete(codes: string[]): Promise<{ requested: number }>;
  restock(days: number): Promise<RestockResponse>;

  // --- wave 2: sales ---
  invoiceSettings(): Promise<InvoiceSettings>;
  /** `GET /purchases/search`, newest first; `page` is 1-based. Free text is sent without regex characters. */
  sales(query: SaleSearch, page?: number): Promise<SalePage>;
  /** `GET /vendor-purchase-invoices`; `page` is 0-based. */
  vendorBills(text: string, page?: number): Promise<VendorBillPage>;
  vendorBill(id: string): Promise<VendorBill>;
  /**
   * The batches of these ids, each tagged with the id it was asked by (`inventoryId`). The answer
   * of `POST /inventory/by-ids` has no batch id and leaves out ids it cannot find, so when it
   * comes back short each batch is read on its own (`GET /inventory/{id}`) rather than guessed.
   */
  lotsByIds(ids: string[]): Promise<LotDetail[]>;
  /** `GET /refund`; `invoiceNo` is an exact match; `page` is 1-based. */
  customerReturns(filter?: { invoiceNo?: string }, page?: number): Promise<CustomerReturnPage>;
  /** `POST /refund`. It has no idempotency key: never retried by the app. */
  returnToCustomer(request: CustomerReturnRequest): Promise<CustomerReturnResult>;
  creditNotePdf(refundId: string, printer: PrinterType): PdfSource;
  /** `GET /vendor-purchase-returns`; `page` is 1-based. */
  vendorReturns(page?: number): Promise<VendorReturnPage>;
  /** `POST /vendor-purchase-returns`. No idempotency key: never retried by the app. */
  returnToVendor(request: VendorReturnRequest): Promise<VendorReturnResult>;
  debitNotePdf(returnId: string, printer: PrinterType): PdfSource;
  /** `GET /estimates`; null state = every state but discarded; `page` is 0-based. */
  sellEstimates(
    state: SellEstimateState | null,
    text?: string,
    page?: number,
  ): Promise<SellEstimatePage>;
  sellEstimate(id: string): Promise<CartResponse>;
  createSellEstimate(request: CreateSellEstimateRequest): Promise<CartResponse>;
  lockSellEstimate(id: string): Promise<CartResponse>;
  convertSellEstimate(id: string): Promise<ConvertSellEstimateResult>;
  discardSellEstimate(id: string): Promise<void>;
  /** `PUT /inventory/{id}` with only the changed prices; answers the batch with its new selling price. */
  updatePrices(lotId: string, update: PriceUpdate): Promise<LotDetail>;
  // --- wave 4: reports and accounting (read-only) ---
  planEntitlements(): Promise<ShopEntitlements>;
  analyticsSales(q: AnalyticsPeriodQuery): Promise<SalesAnalytics>;
  analyticsProfit(q: AnalyticsPeriodQuery): Promise<ProfitAnalytics>;
  /** Every lot of the shop now: no dates. */
  analyticsInventory(): Promise<InventoryAnalytics>;
  analyticsVendors(q: AnalyticsPeriodQuery): Promise<VendorAnalytics>;
  analyticsCustomers(q: AnalyticsPeriodQuery): Promise<CustomerAnalytics>;
  analyticsProducts(q: AnalyticsPeriodQuery): Promise<ProductAnalytics>;
  misMoney(side: 'vendor' | 'customer', q: MisMoneyQuery): Promise<MisMoneyReport>;
  misSales(q: MisSalesQuery): Promise<MisSalesReport>;
  misStock(q: MisStockQuery): Promise<MisStockReport>;
  /** A MIS file's address and headers (the report's filters, no paging). */
  misFile(
    report: MisReport,
    q: MisMoneyQuery | MisSalesQuery | MisStockQuery,
    kind: MisFileKind,
  ): { url: string; headers: Record<string, string> };
  /** No `asOf`: everything posted so far. */
  accountingTrialBalance(asOf?: string): Promise<TrialBalance>;
  accountingJournals(q: AccountingJournalQuery): Promise<JournalEntriesPage>;
  accountingJournal(id: string): Promise<JournalEntry>;
  accountingLedger(accountId: string, q: AccountingLedgerQuery): Promise<LedgerPage>;
  gstr1(period: string): Promise<Gstr1Report>;
  gstr2(period: string): Promise<Gstr2Report>;
  gstr3b(period: string): Promise<Gstr3bReport>;
  /** A GST file's address and headers (`period` = `YYYY-MM`). */
  gstFile(kind: GstFileKind, period: string): { url: string; headers: Record<string, string> };
  // --- wave 5: HR for owners (every path under /hr needs the HR permission named in contracts) ---
  employees(params: EmployeeListParams): Promise<EmployeesPage>;
  employee(id: string): Promise<Employee>;
  createEmployee(body: SaveEmployeeRequest): Promise<Employee>;
  /** A full replace: build the body with `employeeEditBody` (staff/employeeForm.ts). */
  updateEmployee(id: string, body: SaveEmployeeRequest): Promise<Employee>;
  exitEmployee(id: string, exitDate: string): Promise<Employee>;
  requestEmployeeProfile(id: string): Promise<Employee>;
  hrJoinRequests(): Promise<JoinRequestsPage>;
  joinRequest(id: string): Promise<JoinRequestDetail>;
  approveJoinRequest(
    id: string,
    body: { mode: 'CREATE' | 'LINK'; employeeId?: string },
  ): Promise<JoinRequestDecision>;
  rejectJoinRequest(id: string, reason?: string | null): Promise<JoinRequestDecision>;
  profileChanges(): Promise<ProfileChange[]>;
  decideProfileChange(id: string, approve: boolean, note?: string | null): Promise<ProfileChange>;
  /** No `asOf`: the server's today (IST); `data.date` says which day it is. */
  attendanceDaily(asOf?: string): Promise<DailyRegister>;
  saveAttendance(rows: SaveDayRow[]): Promise<AttendanceRow[]>;
  markUnmarkedPresent(body: MarkUnmarkedPresentRequest): Promise<{ marked: number }>;
  attendanceRequests(): Promise<AttendanceRequestsPage>;
  /** No times: approved as asked (`{}`), so a request with several sessions keeps them. */
  approveAttendanceRequest(id: string): Promise<AttendanceRequest>;
  rejectAttendanceRequest(id: string, note?: string | null): Promise<AttendanceRequest>;
  leaveRequests(status: LeaveRequestStatus, employeeId?: string): Promise<LeaveRequestsPage>;
  previewLeave(params: {
    employeeId: string;
    leaveTypeId: string;
    from: string;
    to: string;
    halfDay: boolean;
  }): Promise<LeavePreview>;
  recordLeave(body: RecordLeaveRequest): Promise<LeaveRequest>;
  decideLeave(id: string, decision: LeaveDecision, note?: string | null): Promise<LeaveRequest>;
  leaveBalances(employeeId?: string): Promise<LeaveBalanceRow[]>;
  leaveTypes(): Promise<LeaveType[]>;
  addLeaveType(body: SaveLeaveTypeRequest): Promise<LeaveType>;
  updateLeaveType(id: string, body: SaveLeaveTypeRequest): Promise<LeaveType>;
  payrollRuns(): Promise<PayrollRun[]>;
  startPayrollRun(period: string): Promise<PayrollRun>;
  payrollRun(runId: string): Promise<PayrollRun>;
  recalculatePayrollRun(runId: string): Promise<PayrollRun>;
  finalisePayrollRun(runId: string): Promise<PayrollRun>;
  /** Lines already paid are reported, not paid again: a retry is safe. */
  paySalaries(runId: string, body: PaySalariesRequest): Promise<SalaryPaymentsResult>;
  undoSalaryPayment(runId: string, lineId: string, reason?: string | null): Promise<PayrollLine>;
  payslipPdf(runId: string, lineId: string): { url: string; headers: Record<string, string> };
  advances(): Promise<Advance[]>;
  giveAdvance(body: GiveAdvanceRequest): Promise<Advance>;
  notices(): Promise<NoticesPage>;
  noticeRecipients(): Promise<NoticeRecipient[]>;
  sendNotice(body: CreateNoticeRequest): Promise<Notice>;
  hrSettings(): Promise<HrSettings>;
  holidays(year: number): Promise<Holiday[]>;
  addHoliday(body: SaveHolidayRequest): Promise<Holiday>;
  updateHoliday(id: string, body: SaveHolidayRequest): Promise<Holiday>;
  deleteHoliday(id: string): Promise<void>;
  // --- end wave 5 ---
}

// --- parity: staff (the calls live in `staffParityCalls.ts`) ---
// eslint-disable-next-line @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type
export interface ShopClient extends StaffParityCalls {}
// --- end parity: staff ---

/** A PDF to download: its address and the headers the download must send. */
export interface PdfSource {
  url: string;
  headers: Record<string, string>;
}

/** One page of a wave 2 list (sales, returns, bills, estimates). */
export const LIST_PAGE_SIZE = 20;

// --- wave 4: query building ---

/** One page of MIS rows (the server caps a page at 200). */
export const MIS_PAGE_SIZE = 50;
/** One page of journal entries (the server caps it at 100) and of ledger rows (200). */
export const JOURNAL_PAGE_SIZE = 20;
export const LEDGER_PAGE_SIZE = 50;

/** Dates are sent only as a pair: the server ignores one alone, and ignores both with a source. */
export interface AccountingJournalQuery {
  sourceType?: JournalSource;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

export interface AccountingLedgerQuery {
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

type QueryValue = string | number | boolean | null | undefined | readonly string[];

/** `a=1&b=x%20y`: empty values, `false` flags and empty lists left out; lists joined with `,`. */
export function queryString(params: Record<string, QueryValue>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === false || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length > 0) parts.push(`${key}=${encodeURIComponent(value.join(','))}`);
      continue;
    }
    const text = typeof value === 'string' ? value.trim() : String(value);
    if (text !== '') parts.push(`${key}=${encodeURIComponent(text)}`);
  }
  return parts.join('&');
}

const MIS_FILE_TYPE: Record<MisFileKind, string> = {
  pdf: 'application/pdf',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const GST_FILE_PATH: Record<GstFileKind, string> = {
  gstr1: '/taxation/gstr1/download',
  'gstr1-json': '/taxation/gstr1/download/offline-return',
  gstr2: '/taxation/gstr2/download',
  gstr3b: '/taxation/gstr3b/download',
};

/** The bill-photo scan can take a while (several pages, a busy reader). */
export const PARSE_TIMEOUT_MS = 90_000;

/** Regex characters taken out of a barcode search: the server puts the text into a pattern as it is. */
export function plainSearchText(text: string): string {
  return text
    .replace(/[\\^$.*+?()[\]{}|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `&q=<text>` for a list search (regex characters taken out), or nothing for a blank search. */
function searchParam(query: string): string {
  const q = plainSearchText(query);
  return q ? `&q=${encodeURIComponent(q)}` : '';
}

export function createShopClient(deps: ShopClientDeps): ShopClient {
  const { transport, baseUrl } = deps;

  function headers(): Record<string, string> {
    const sent: Record<string, string> = {};
    const token = deps.token();
    if (token) sent.Authorization = `Bearer ${token}`;
    const shopId = deps.shopId();
    if (shopId) sent['X-Shop-Id'] = shopId;
    return sent;
  }

  async function call<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    timeoutMs?: number,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    try {
      const sent = extraHeaders ? { ...headers(), ...extraHeaders } : headers();
      return await transport.send<T>(method, `${baseUrl}${path}`, sent, body, timeoutMs);
    } catch (error) {
      if (isNotAuthenticated(error)) {
        deps.onSessionEnded();
      } else if (isPlanExpiredRefusal(error)) {
        deps.onPlanExpired?.();
      }
      throw error;
    }
  }

  const enc = encodeURIComponent;

  function pdf(path: string, printer?: PrinterType): PdfSource {
    return {
      url: `${baseUrl}${path}${printer ? `?printerType=${printer}` : ''}`,
      headers: { ...headers(), Accept: 'application/pdf' },
    };
  }

  /** `name=value` pairs with a value, joined into a query string. */
  function query(params: Record<string, string | number | undefined | null>): string {
    return Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${k}=${enc(String(v))}`)
      .join('&');
  }

  return {
    // A 401 here is a wrong password, not an ended session: no `onSessionEnded`.
    login: (request) => transport.send<LoginResponse>('POST', `${baseUrl}/auth/login`, {}, request),

    async logout(request) {
      await transport.send<unknown>('POST', `${baseUrl}/auth/logout`, headers(), request);
    },

    async myShops() {
      const list = await call<UserShopListResponse>('GET', '/users/me/shops');
      return list?.data ?? [];
    },

    async setActiveShop(shopId) {
      await call<unknown>('POST', '/users/me/active-shop', { shopId });
    },

    shopSchema: () => call<ShopSchema>('GET', '/shops/me/schema'),

    dashboard: () => call<DashboardResponse>('GET', '/dashboard'),

    search(text, surface, page = 0) {
      const request: SearchRequest = {
        text: text.trim(),
        textMode: 'pattern',
        filters: [],
        match: 'all',
        facets: [],
        sort: null,
        page,
        size: SEARCH_PAGE_SIZE,
        includeZeroStock: surface === 'product-search',
        surface,
      };
      return call<SearchResponse>('POST', '/inventory/search', request);
    },

    inventoryItem: (id) => call<InventoryItem>('GET', `/inventory/${enc(id)}`),

    createBill: (request) => call<CartResponse>('POST', '/cart/quotations', request),

    bill: (purchaseId) => call<CartResponse>('GET', `/cart?purchaseId=${enc(purchaseId)}`),

    changeBill: (request) => call<CartResponse>('POST', '/cart/upsert', request),

    setBillStatus: (request) => call<CartResponse>('PUT', '/cart/status', request),

    async discardBill(purchaseId) {
      await call<unknown>('DELETE', `/cart/quotations/${enc(purchaseId)}`);
    },

    invoicePdf: (purchaseId, printer) => pdf(`/invoices/${enc(purchaseId)}/pdf`, printer),

    customers: (query) =>
      call<CustomerListResponse>(
        'GET',
        `/customers?page=0&limit=20&q=${enc(plainSearchText(query))}`,
      ),

    async creditAccounts() {
      const accounts = await call<CreditAccount[]>('GET', '/credit/accounts');
      return (accounts ?? []).map((a) => ({ ...a, currentBalance: Number(a.currentBalance) || 0 }));
    },

    creditEntries: (accountId, page = 0, size = 30) =>
      call<CreditEntriesPage>(
        'GET',
        `/credit/accounts/${enc(accountId)}/entries?page=${page}&size=${size}`,
      ),

    recordSettlement: (request) => call<CreditEntry>('POST', '/credit/settlement', request),

    // --- wave 3: contacts and reminders ---
    customerList: (query, page = 0, limit = 30) =>
      call<CustomerFullList>('GET', `/customers?page=${page}&limit=${limit}${searchParam(query)}`),
    createCustomer: (body) => call<CustomerFull>('POST', '/customers', body),
    updateCustomer: (customerId, body) =>
      call<CustomerFull>('PATCH', `/customers/${enc(customerId)}`, body),
    vendorList: (query, page = 0, limit = 30) =>
      call<VendorFullList>('GET', `/vendors?page=${page}&limit=${limit}${searchParam(query)}`),
    vendorFull: (vendorId) => call<VendorFull>('GET', `/vendors/${enc(vendorId)}`),
    updateVendor: (vendorId, body) => call<VendorFull>('PATCH', `/vendors/${enc(vendorId)}`, body),
    reminders: (page = 0, size = 50) =>
      call<ReminderPage>('GET', `/reminders/details?page=${page}&size=${Math.max(1, size)}`),
    reminder: (id) => call<ReminderRow>('GET', `/reminders/${enc(id)}/details`),
    createReminder: (body) => call<ReminderWritten>('POST', '/reminders', body),
    updateReminder: (id, body) => call<ReminderWritten>('PUT', `/reminders/${enc(id)}`, body),
    async deleteReminder(id) {
      return Number(await call<number>('DELETE', `/reminders/${enc(id)}`)) || 0;
    },
    expiryBuckets: (expiringSoonDays = 30) =>
      call<ExpiryBuckets>('GET', `/reminders/expiry-buckets?expiringSoonDays=${expiringSoonDays}`),
    lowStock: (page = 0, size = 50) =>
      call<LowStockPage>('GET', `/inventory/low-stock?page=${page}&size=${Math.max(1, size)}`),
    setThreshold: (inventoryId, thresholdCount) =>
      call<InventoryItem>('PUT', `/inventory/${enc(inventoryId)}`, { thresholdCount }),
    // --- end wave 3 ---

    shopAccess: () => call<ShopAccess>('GET', '/shops/me/access'),
    shopCapabilities: () => call<ShopCapabilities>('GET', '/shops/me/capabilities'),
    shopSchemaFull: () => call<ShopSchemaFull>('GET', '/shops/me/schema?mode=regular'),
    async packagingUnits() {
      const units = await call<PackagingUnit[]>('GET', '/inventory/packaging-units');
      return (units ?? []).filter((u) => Boolean(u?.uqc));
    },
    hsnGstRates: (hsn) => call<HsnGstRates>('GET', `/taxation/hsn-gst-rates?hsn=${enc(hsn)}`),
    async searchVendors(query) {
      const text = query.trim();
      if (text === '') return [];
      return (await call<Vendor[]>('GET', `/vendors/search?q=${enc(text)}`)) ?? [];
    },
    vendor: (vendorId) => call<Vendor>('GET', `/vendors/${enc(vendorId)}`),
    createVendor: (request) => call<Vendor>('POST', '/vendors', request),
    async suggestProducts(query) {
      return (
        (await call<ProductSuggestion[]>('GET', `/products/suggest?q=${enc(query.trim())}`)) ?? []
      );
    },
    async productsByBarcode(code) {
      return (
        (await call<ProductSuggestion[]>('GET', `/products/by-barcode?code=${enc(code.trim())}`)) ??
        []
      );
    },
    lastInventory: (productId) =>
      call<LastInventory | null>('GET', `/products/${enc(productId)}/last-inventory`),
    previewPurchase: (request) =>
      call<PurchasePreview>('POST', '/vendor-purchase-invoices/preview-totals', request),
    addStock: (request) =>
      call<BulkStockResponse>('POST', '/inventory/bulk', request, PARSE_TIMEOUT_MS),
    parseBillPhotos(photos) {
      const form = new FormData();
      for (const photo of photos) {
        // React Native's FormData takes a file as { uri, name, type }.
        form.append('images', {
          uri: photo.uri,
          name: photo.name,
          type: 'image/jpeg',
        } as unknown as Blob);
      }
      return call<ParsedBill>('POST', '/inventory/parse-invoice', form, PARSE_TIMEOUT_MS);
    },
    entryEstimates: (state, page = 0) =>
      call<EntryEstimateList>(
        'GET',
        `/stock-entry-estimates?page=${page}&size=20${state ? `&state=${state}` : ''}`,
      ),
    entryEstimate: (id) => call<EntryEstimate>('GET', `/stock-entry-estimates/${enc(id)}`),
    saveEntryEstimate: (id, body) =>
      id
        ? call<EntryEstimate>('PUT', `/stock-entry-estimates/${enc(id)}`, body)
        : call<EntryEstimate>('POST', '/stock-entry-estimates', body),
    lockEntryEstimate: (id) =>
      call<EntryEstimate>('POST', `/stock-entry-estimates/${enc(id)}/lock`, {}),
    async discardEntryEstimate(id) {
      await call<unknown>('DELETE', `/stock-entry-estimates/${enc(id)}`);
    },
    markEntryEstimateConverted: (id, vendorPurchaseInvoiceId) =>
      call<EntryEstimate>('POST', `/stock-entry-estimates/${enc(id)}/mark-converted`, {
        vendorPurchaseInvoiceId,
      }),
    corrections: (status, size = 30) =>
      call<CorrectionList>(
        'GET',
        `/inventory-corrections?page=0&size=${size}${status ? `&status=${status}` : ''}`,
      ),
    createCorrection: (request) => call<Correction>('POST', '/inventory-corrections', request),
    approveCorrectionLine: (correctionId, lineId) =>
      call<Correction>(
        'POST',
        `/inventory-corrections/${enc(correctionId)}/lines/${enc(lineId)}/approve`,
        {},
      ),
    rejectCorrectionLine: (correctionId, lineId, reason) =>
      call<Correction>(
        'POST',
        `/inventory-corrections/${enc(correctionId)}/lines/${enc(lineId)}/reject`,
        {
          reason: reason?.trim() ? reason.trim() : null,
        },
      ),
    async barcodes({ source, status, query }) {
      const params = [`source=${source}`, 'limit=200'];
      if (status) params.push(`status=${status}`);
      const q = plainSearchText(query ?? '');
      if (q) params.push(`q=${enc(q)}`);
      const list = await call<{ items: BarcodeItem[] }>('GET', `/barcodes?${params.join('&')}`);
      return list?.items ?? [];
    },
    async generateBarcodes(count, batchId) {
      const list = await call<{ items: BarcodeItem[] }>('POST', '/barcodes/generate', {
        count,
        ...(batchId?.trim() ? { batchId: batchId.trim() } : {}),
      });
      return list?.items ?? [];
    },
    attachBarcode: (code, productId) =>
      call<BarcodeItem>('POST', `/barcodes/${enc(code)}/attach`, { productId }),
    deleteBarcodes: (codes) =>
      call<{ deleted: number; skipped: number }>('POST', '/barcodes/delete', { codes }),
    requestBarcodeDelete: (codes) =>
      call<{ requested: number }>('POST', '/barcodes/delete-requests', { codes }),
    rejectBarcodeDelete: (codes) =>
      call<{ requested: number }>('POST', '/barcodes/delete-requests/reject', { codes }),
    restock: (days) => call<RestockResponse>('GET', `/inventory/purchase-suggestions?days=${days}`),

    // --- wave 6: team, plan and profile (`teamPlanCalls.ts`) ---
    ...createTeamPlanCalls({
      call,
      async callKeepSession<T>(method: HttpMethod, path: string, body?: unknown) {
        try {
          return await transport.send<T>(method, `${baseUrl}${path}`, headers(), body);
        } catch (error) {
          if (isPlanExpiredRefusal(error)) deps.onPlanExpired?.();
          throw error;
        }
      },
      shopId: deps.shopId,
    }),
    // --- wave 2: sales ---
    invoiceSettings: () => call<InvoiceSettings>('GET', '/shops/active-shop/invoice-settings'),
    sales: (search, page = 1) =>
      call<SalePage>(
        'GET',
        `/purchases/search?${query({
          page,
          limit: LIST_PAGE_SIZE,
          from: search.from,
          to: search.to,
          invoiceNo: plainSearchText(search.invoiceNo ?? ''),
          customer: plainSearchText(search.customer ?? ''),
        })}`,
      ),
    vendorBills: (text, page = 0) =>
      call<VendorBillPage>(
        'GET',
        `/vendor-purchase-invoices?${query({
          page,
          size: LIST_PAGE_SIZE,
          q: plainSearchText(text),
        })}`,
      ),
    vendorBill: (id) => call<VendorBill>('GET', `/vendor-purchase-invoices/${enc(id)}`),
    async lotsByIds(ids) {
      const wanted = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
      if (wanted.length === 0) return [];
      const answer =
        (await call<LotDetail[]>('POST', '/inventory/by-ids', { inventoryIds: wanted })) ?? [];
      if (answer.length === wanted.length) {
        return answer.map((lot, i) => ({ ...lot, inventoryId: wanted[i] }));
      }
      const each = await Promise.all(
        wanted.map((id) =>
          call<LotDetail>('GET', `/inventory/${enc(id)}`).then(
            (lot) => ({ ...lot, inventoryId: id }),
            (error: unknown) => {
              if (isServerRefusal(error)) return null;
              throw error;
            },
          ),
        ),
      );
      return each.filter((lot): lot is LotDetail => lot !== null);
    },
    customerReturns: (filter = {}, page = 1) =>
      call<CustomerReturnPage>(
        'GET',
        `/refund?${query({ page, limit: LIST_PAGE_SIZE, invoiceNo: filter.invoiceNo?.trim() })}`,
      ),
    returnToCustomer: (request) => call<CustomerReturnResult>('POST', '/refund', request),
    creditNotePdf: (refundId, printer) => pdf(`/refund/${enc(refundId)}/pdf`, printer),
    vendorReturns: (page = 1) =>
      call<VendorReturnPage>(
        'GET',
        `/vendor-purchase-returns?${query({ page, limit: LIST_PAGE_SIZE })}`,
      ),
    returnToVendor: (request) =>
      call<VendorReturnResult>('POST', '/vendor-purchase-returns', request),
    debitNotePdf: (returnId, printer) =>
      pdf(`/vendor-purchase-returns/${enc(returnId)}/pdf`, printer),
    sellEstimates: (state, text = '', page = 0) =>
      call<SellEstimatePage>(
        'GET',
        `/estimates?${query({ state, q: text.trim(), page, size: LIST_PAGE_SIZE })}`,
      ),
    sellEstimate: (id) => call<CartResponse>('GET', `/estimates/${enc(id)}`),
    createSellEstimate: (request) => call<CartResponse>('POST', '/estimates', request),
    lockSellEstimate: (id) => call<CartResponse>('POST', `/estimates/${enc(id)}/lock`, {}),
    convertSellEstimate: (id) =>
      call<ConvertSellEstimateResult>('POST', `/estimates/${enc(id)}/convert`, {}),
    async discardSellEstimate(id) {
      await call<unknown>('DELETE', `/estimates/${enc(id)}`);
    },
    updatePrices: (lotId, update) => call<LotDetail>('PUT', `/inventory/${enc(lotId)}`, update),
    // --- wave 4: reports and accounting (read-only) ---
    planEntitlements: () => call<ShopEntitlements>('GET', '/plans/shop/entitlements'),
    // Analytics calls are heavy on the server (3 at once): each asks for one list, a small top-N.
    analyticsSales: (q) =>
      call<SalesAnalytics>(
        'GET',
        `/analytics/sales?${queryString({ ...q, groupBy: 'product', topN: 10, compare: true })}`,
      ),
    analyticsProfit: (q) =>
      call<ProfitAnalytics>(
        'GET',
        `/analytics/profit?${queryString({ ...q, groupBy: 'product' })}`,
      ),
    analyticsInventory: () =>
      call<InventoryAnalytics>('GET', `/analytics/inventory?${queryString({ listLimit: 20 })}`),
    analyticsVendors: (q) =>
      call<VendorAnalytics>('GET', `/analytics/vendors?${queryString({ ...q })}`),
    analyticsCustomers: (q) =>
      call<CustomerAnalytics>(
        'GET',
        `/analytics/customers?${queryString({ ...q, topN: 10, includeAll: false })}`,
      ),
    analyticsProducts: (q) =>
      call<ProductAnalytics>('GET', `/analytics/products?${queryString({ ...q, topN: 20 })}`),
    misMoney: (side, q) =>
      call<MisMoneyReport>(
        'GET',
        `/mis/${side}-money?${queryString({ size: MIS_PAGE_SIZE, page: 0, ...q })}`,
      ),
    misSales: (q) =>
      call<MisSalesReport>(
        'GET',
        `/mis/sales?${queryString({ size: MIS_PAGE_SIZE, page: 0, ...q })}`,
      ),
    misStock: (q) =>
      call<MisStockReport>(
        'GET',
        `/mis/stock?${queryString({ size: MIS_PAGE_SIZE, page: 0, ...q })}`,
      ),
    misFile(report, q, kind) {
      const { page: _page, size: _size, ...filters } = q;
      const query = queryString(filters as Record<string, QueryValue>);
      return {
        url: `${baseUrl}/mis/${report}/${kind}${query ? `?${query}` : ''}`,
        headers: { ...headers(), Accept: MIS_FILE_TYPE[kind] },
      };
    },
    accountingTrialBalance: (asOf) =>
      call<TrialBalance>(
        'GET',
        `/accounting/reports/trial-balance${asOf ? `?asOf=${enc(asOf)}` : ''}`,
      ),
    accountingJournals: ({ sourceType, from, to, page = 0, size = JOURNAL_PAGE_SIZE }) =>
      call<JournalEntriesPage>(
        'GET',
        `/accounting/journal-entries?${queryString(
          sourceType ? { sourceType, page, size } : { from, to, page, size },
        )}`,
      ),
    accountingJournal: (id) => call<JournalEntry>('GET', `/accounting/journal-entries/${enc(id)}`),
    accountingLedger: (accountId, { from, to, page = 0, size = LEDGER_PAGE_SIZE }) =>
      call<LedgerPage>(
        'GET',
        `/accounting/ledger/${enc(accountId)}?${queryString(
          from && to ? { from, to, page, size } : { page, size },
        )}`,
      ),
    gstr1: (period) => call<Gstr1Report>('GET', `/taxation/gstr1?period=${enc(period)}`),
    gstr2: (period) => call<Gstr2Report>('GET', `/taxation/gstr2?period=${enc(period)}`),
    gstr3b: (period) => call<Gstr3bReport>('GET', `/taxation/gstr3b?period=${enc(period)}`),
    gstFile: (kind, period) => ({
      url: `${baseUrl}${GST_FILE_PATH[kind]}?period=${enc(period)}`,
      headers: {
        ...headers(),
        Accept: kind === 'gstr1-json' ? 'application/json' : MIS_FILE_TYPE.excel,
      },
    }),
    // --- wave 5: HR for owners ---
    employees({ q, status, page = 0, size = 50 }) {
      const params = [`page=${page}`, `size=${size}`];
      if (status) params.push(`status=${status}`);
      const text = (q ?? '').trim().slice(0, 100);
      if (text) params.push(`q=${enc(text)}`);
      return call<EmployeesPage>('GET', `/hr/employees?${params.join('&')}`);
    },
    employee: (id) => call<Employee>('GET', `/hr/employees/${enc(id)}`),
    createEmployee: (body) => call<Employee>('POST', '/hr/employees', body),
    updateEmployee: (id, body) => call<Employee>('PUT', `/hr/employees/${enc(id)}`, body),
    exitEmployee: (id, exitDate) =>
      call<Employee>('POST', `/hr/employees/${enc(id)}/exit`, { exitDate }),
    requestEmployeeProfile: (id) =>
      call<Employee>('POST', `/hr/employees/${enc(id)}/request-profile`, {}),
    hrJoinRequests: () =>
      call<JoinRequestsPage>('GET', '/hr/join-requests?status=PENDING&page=0&size=50'),
    joinRequest: (id) => call<JoinRequestDetail>('GET', `/hr/join-requests/${enc(id)}`),
    approveJoinRequest: (id, body) =>
      call<JoinRequestDecision>('POST', `/hr/join-requests/${enc(id)}/approve`, body),
    rejectJoinRequest: (id, reason) =>
      call<JoinRequestDecision>('POST', `/hr/join-requests/${enc(id)}/reject`, {
        reason: reason?.trim() || null,
      }),
    async profileChanges() {
      return (await call<ProfileChange[]>('GET', '/hr/profile-changes?status=PENDING')) ?? [];
    },
    decideProfileChange: (id, approve, note) =>
      call<ProfileChange>(
        'POST',
        `/hr/profile-changes/${enc(id)}/${approve ? 'approve' : 'reject'}`,
        { note: note?.trim() || null },
      ),
    attendanceDaily: (asOf) =>
      call<DailyRegister>('GET', `/hr/attendance/daily${asOf ? `?asOf=${enc(asOf)}` : ''}`),
    async saveAttendance(rows) {
      return (await call<AttendanceRow[]>('PUT', '/hr/attendance/days', { rows })) ?? [];
    },
    markUnmarkedPresent: (body) =>
      call<{ marked: number }>('POST', '/hr/attendance/mark-unmarked-present', body),
    attendanceRequests: () =>
      call<AttendanceRequestsPage>('GET', '/hr/attendance-requests?status=PENDING&page=0&size=50'),
    approveAttendanceRequest: (id) =>
      call<AttendanceRequest>('POST', `/hr/attendance-requests/${enc(id)}/approve`, {}),
    rejectAttendanceRequest: (id, note) =>
      call<AttendanceRequest>('POST', `/hr/attendance-requests/${enc(id)}/reject`, {
        note: note?.trim() || null,
      }),
    leaveRequests: (status, employeeId) =>
      call<LeaveRequestsPage>(
        'GET',
        `/hr/leave-requests?status=${status}&page=0&size=100${
          employeeId ? `&employeeId=${enc(employeeId)}` : ''
        }`,
      ),
    previewLeave: ({ employeeId, leaveTypeId, from, to, halfDay }) =>
      call<LeavePreview>(
        'GET',
        `/hr/leave-requests/preview?employeeId=${enc(employeeId)}&leaveTypeId=${enc(
          leaveTypeId,
        )}&from=${enc(from)}&to=${enc(to)}&halfDay=${halfDay}`,
      ),
    recordLeave: (body) => call<LeaveRequest>('POST', '/hr/leave-requests', body),
    decideLeave(id, decision, note) {
      const path =
        decision === 'approve-cancel'
          ? 'cancel/approve'
          : decision === 'keep'
          ? 'cancel/keep'
          : decision;
      return call<LeaveRequest>('POST', `/hr/leave-requests/${enc(id)}/${path}`, {
        note: note?.trim() || null,
      });
    },
    async leaveBalances(employeeId) {
      return (
        (await call<LeaveBalanceRow[]>(
          'GET',
          `/hr/leave-balances${employeeId ? `?employeeId=${enc(employeeId)}` : ''}`,
        )) ?? []
      );
    },
    async leaveTypes() {
      return (await call<LeaveType[]>('GET', '/hr/leave-types')) ?? [];
    },
    addLeaveType: (body) => call<LeaveType>('POST', '/hr/leave-types', body),
    updateLeaveType: (id, body) => call<LeaveType>('PUT', `/hr/leave-types/${enc(id)}`, body),
    async payrollRuns() {
      return (await call<PayrollRun[]>('GET', '/hr/payroll-runs')) ?? [];
    },
    startPayrollRun: (period) =>
      call<PayrollRun>('POST', '/hr/payroll-runs', { period }, PARSE_TIMEOUT_MS),
    payrollRun: (runId) => call<PayrollRun>('GET', `/hr/payroll-runs/${enc(runId)}`),
    recalculatePayrollRun: (runId) =>
      call<PayrollRun>('POST', `/hr/payroll-runs/${enc(runId)}/recalculate`, {}, PARSE_TIMEOUT_MS),
    finalisePayrollRun: (runId) =>
      call<PayrollRun>('POST', `/hr/payroll-runs/${enc(runId)}/finalise`, {}, PARSE_TIMEOUT_MS),
    paySalaries: (runId, body) =>
      call<SalaryPaymentsResult>('POST', `/hr/payroll-runs/${enc(runId)}/payments`, body),
    undoSalaryPayment: (runId, lineId, reason) =>
      call<PayrollLine>(
        'POST',
        `/hr/payroll-runs/${enc(runId)}/lines/${enc(lineId)}/payment/undo`,
        { reason: reason?.trim() || null },
      ),
    payslipPdf: (runId, lineId) => ({
      url: `${baseUrl}/hr/payroll-runs/${enc(runId)}/lines/${enc(lineId)}/payslip`,
      headers: { ...headers(), Accept: 'application/pdf' },
    }),
    async advances() {
      return (await call<Advance[]>('GET', '/hr/advances')) ?? [];
    },
    giveAdvance: (body) => call<Advance>('POST', '/hr/advances', body),
    notices: () => call<NoticesPage>('GET', '/hr/notices?page=0&size=50'),
    async noticeRecipients() {
      return (await call<NoticeRecipient[]>('GET', '/hr/notices/recipients')) ?? [];
    },
    sendNotice: (body) => call<Notice>('POST', '/hr/notices', body),
    hrSettings: () => call<HrSettings>('GET', '/hr/settings'),
    async holidays(year) {
      return (await call<Holiday[]>('GET', `/hr/holidays?year=${year}`)) ?? [];
    },
    addHoliday: (body) => call<Holiday>('POST', '/hr/holidays', body),
    updateHoliday: (id, body) => call<Holiday>('PUT', `/hr/holidays/${enc(id)}`, body),
    async deleteHoliday(id) {
      await call<unknown>('DELETE', `/hr/holidays/${enc(id)}`);
    },
    // --- end wave 5 ---
    // --- wave 7: cafe ---
    ...cafeClientMethods({
      call: (method, path, body, extra) => call(method, path, body, undefined, extra),
      download: (path, accept) => ({
        url: `${baseUrl}${path}`,
        headers: { ...headers(), Accept: accept },
      }),
      // --- parity: cafe: a binary POST (stamped reprint, order / round paper) ---
      postDownload: (path, accept, extra) => ({
        url: `${baseUrl}${path}`,
        headers: { ...headers(), ...extra, Accept: accept },
        method: 'POST',
      }),
      // --- end parity: cafe ---
    }),
    // --- end wave 7 ---
    // --- parity: sales (`salesCalls.ts`) ---
    ...createSalesCalls({ call: (method, path, body) => call(method, path, body) }),
    // --- end parity: sales ---
    // --- parity: search and products (`searchCalls.ts`) ---
    ...createSearchCalls({ call }),
    // --- end parity: search and products ---
    // --- parity: setup ---
    ...createSetupCalls({
      call: (method, path, body) => call(method, path, body),
      download: (path, accept) => ({
        url: `${baseUrl}${path}`,
        headers: { ...headers(), Accept: accept },
      }),
      shopId: deps.shopId,
    }),
    // --- end parity: setup ---
    // --- parity: reports ---
    ...createReportsCalls({ call }),
    // --- end parity: reports ---
    // --- parity: staff ---
    ...staffParityCalls({
      call: (method, path, body, extra) => call(method, path, body, undefined, extra),
      download: (path, accept) => ({
        url: `${baseUrl}${path}`,
        headers: { ...headers(), Accept: accept },
      }),
    }),
    // --- end parity: staff ---
  };
}

// --- parity: reports ---
/** The reports, analytics and accounting calls live in `reportsCalls.ts`. */
// eslint-disable-next-line @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type
export interface ShopClient extends ReportsCalls {}
// --- end parity: reports ---
