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
import type {
  AnalyticsPeriodQuery,
  CustomerAnalytics,
  Gstr1Report,
  Gstr2Report,
  Gstr3bReport,
  InventoryAnalytics,
  JournalEntriesPage,
  JournalEntry,
  JournalSource,
  LedgerPage,
  MisFileKind,
  MisMoneyQuery,
  MisMoneyReport,
  MisReport,
  MisSalesQuery,
  MisSalesReport,
  MisStockQuery,
  MisStockReport,
  ProductAnalytics,
  ProfitAnalytics,
  SalesAnalytics,
  ShopEntitlements,
  TrialBalance,
  VendorAnalytics,
} from './contracts';
import type { GstFileKind } from '../lib/reportFiles';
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
}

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
  };
}
