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
} from './contracts';
// wave 5: HR for owners
import type {
  Advance,
  AttendanceRequest,
  AttendanceRequestsPage,
  AttendanceRow,
  CreateNoticeRequest,
  DailyRegister,
  Employee,
  EmployeeListParams,
  EmployeesPage,
  GiveAdvanceRequest,
  Holiday,
  HrSettings,
  JoinRequestDecision,
  JoinRequestDetail,
  JoinRequestsPage,
  LeaveBalanceRow,
  LeaveDecision,
  LeavePreview,
  LeaveRequest,
  LeaveRequestStatus,
  LeaveRequestsPage,
  LeaveType,
  MarkUnmarkedPresentRequest,
  Notice,
  NoticeRecipient,
  NoticesPage,
  PayrollLine,
  PayrollRun,
  PaySalariesRequest,
  ProfileChange,
  RecordLeaveRequest,
  SalaryPaymentsResult,
  SaveDayRow,
  SaveEmployeeRequest,
  SaveHolidayRequest,
  SaveLeaveTypeRequest,
  ShopEntitlements,
} from './contracts';
import { isNotAuthenticated, type HttpMethod, type Transport } from './transport';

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
}

/** One search page. The web's Scan & Sell asks for 20 at a time. */
export const SEARCH_PAGE_SIZE = 20;

export interface ShopClient {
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
  /** The invoice PDF's address and the headers a download must send. */
  invoicePdf(purchaseId: string): { url: string; headers: Record<string, string> };
  customers(query: string): Promise<CustomerListResponse>;
  creditAccounts(): Promise<CreditAccount[]>;
  creditEntries(accountId: string, page?: number, size?: number): Promise<CreditEntriesPage>;
  recordSettlement(request: CreateSettlementRequest): Promise<CreditEntry>;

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
  // --- wave 5: HR for owners (every path under /hr needs the HR permission named in contracts) ---
  planEntitlements(): Promise<ShopEntitlements>;
  employees(params: EmployeeListParams): Promise<EmployeesPage>;
  employee(id: string): Promise<Employee>;
  createEmployee(body: SaveEmployeeRequest): Promise<Employee>;
  /** A full replace: build the body with `employeeEditBody` (staff/employeeForm.ts). */
  updateEmployee(id: string, body: SaveEmployeeRequest): Promise<Employee>;
  exitEmployee(id: string, exitDate: string): Promise<Employee>;
  requestEmployeeProfile(id: string): Promise<Employee>;
  joinRequests(): Promise<JoinRequestsPage>;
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

/** The bill-photo scan can take a while (several pages, a busy reader). */
export const PARSE_TIMEOUT_MS = 90_000;

/** Regex characters taken out of a barcode search: the server puts the text into a pattern as it is. */
export function plainSearchText(text: string): string {
  return text
    .replace(/[\\^$.*+?()[\]{}|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  ): Promise<T> {
    try {
      return await transport.send<T>(method, `${baseUrl}${path}`, headers(), body, timeoutMs);
    } catch (error) {
      if (isNotAuthenticated(error)) {
        deps.onSessionEnded();
      }
      throw error;
    }
  }

  const enc = encodeURIComponent;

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

    invoicePdf: (purchaseId) => ({
      url: `${baseUrl}/invoices/${enc(purchaseId)}/pdf`,
      headers: { ...headers(), Accept: 'application/pdf' },
    }),

    customers: (query) =>
      call<CustomerListResponse>('GET', `/customers?page=0&limit=20&q=${enc(query.trim())}`),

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

    // --- wave 5: HR for owners ---
    planEntitlements: () => call<ShopEntitlements>('GET', '/plans/shop/entitlements'),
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
    joinRequests: () =>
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
  };
}
