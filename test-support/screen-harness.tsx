/**
 * Renders a screen the way the app does (theme, services, the shop's bill) with fakes: a client
 * whose every call is a `vi.fn` a test can script, a session fixed at a phase, in-memory storage.
 */
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { PackagingUnit } from '@stockkart/shop-rules';
import { vi, type Mock } from 'vitest';

import type { ShopClient } from '../src/api/shopClient';
import { BillProvider, ServicesProvider, type Services } from '../src/app/services';
import { ShopDataProvider } from '../src/app/shopData';
import { memoryDraftStorage, type DraftStorage } from '../src/features/stock/draftStore';
import { StockDraftProvider } from '../src/features/stock/StockDraftContext';
import type { SessionController, SessionState } from '../src/state/sessionController';
import { createSessionStore, memoryStorage, type ActiveShop } from '../src/state/sessionStore';
import { staticTheme, ThemeContext, type ColorScheme } from '../src/theme';
// wave 7: cafe
import { memoryPunchKeys } from '../src/features/cafe/punchKeys';
import { CAFE_FAKES } from './cafe-fakes';
// --- parity: setup ---
import { SETUP_FAKES } from './setup-fakes';
// --- end parity: setup ---
// --- parity: staff ---
import { STAFF_PARITY_FAKES } from './staff-parity-fakes';
// --- end parity: staff ---

export const SHOP: ActiveShop = {
  shopId: 's1',
  shopName: 'Sharma General Store',
  role: 'OWNER',
  verticalId: 'grocery',
};

/** The packaging units the stack answers with (a few of the 43). */
export const UNITS: PackagingUnit[] = [
  {
    uqc: 'PCS',
    label: 'PIECES',
    sellUnitRule: 'FRACTIONAL_BASE',
    defaultPackUqc: 'BOX',
    allowsUnitsPerPack: true,
  },
  {
    uqc: 'BOX',
    label: 'BOX',
    sellUnitRule: 'FRACTIONAL_BASE',
    defaultPackUqc: 'BOX',
    allowsUnitsPerPack: true,
  },
  {
    uqc: 'KGS',
    label: 'KILOGRAMS',
    sellUnitRule: 'FRACTIONAL_BASE',
    defaultPackUqc: 'BAG',
    allowsUnitsPerPack: true,
  },
];

export const USER = {
  userId: 'u1',
  role: 'OWNER',
  shopId: 's1',
  name: 'Rakesh Sharma',
  email: 'r@shop.in',
};

export type FakeClient = { [K in keyof ShopClient]: Mock & ShopClient[K] };

export function fakeClient(overrides: Partial<Record<keyof ShopClient, unknown>> = {}): FakeClient {
  const never = () => new Promise<never>(() => undefined);
  const base: Record<keyof ShopClient, unknown> = {
    login: never,
    logout: async () => undefined,
    myShops: async () => [],
    setActiveShop: async () => undefined,
    shopSchema: async () => ({ verticalId: 'grocery' }),
    dashboard: never,
    search: async () => ({ data: [], page: { page: 0, size: 20, totalItems: 0, totalPages: 0 } }),
    inventoryItem: never,
    createBill: never,
    bill: never,
    changeBill: never,
    setBillStatus: never,
    discardBill: async () => undefined,
    invoicePdf: (id: string) => ({ url: `https://api.test/invoices/${id}/pdf`, headers: {} }),
    customers: async () => ({ data: [], page: 0, limit: 20, total: 0, totalPages: 0 }),
    creditAccounts: async () => [],
    creditEntries: async () => ({ entries: [], page: 0, size: 30, totalItems: 0, totalPages: 0 }),
    recordSettlement: never,
    // --- wave 3: contacts and reminders ---
    customerList: async () => ({ data: [], page: 0, limit: 30, total: 0, totalPages: 0 }),
    createCustomer: never,
    updateCustomer: never,
    vendorList: async () => ({ data: [], page: 0, limit: 30, total: 0, totalPages: 0 }),
    vendorFull: never,
    updateVendor: never,
    reminders: async () => ({
      data: [],
      meta: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
    }),
    reminder: never,
    createReminder: never,
    updateReminder: never,
    deleteReminder: async () => 1,
    expiryBuckets: async () => ({
      expired: 0,
      expiringWithin7Days: 0,
      expiringWithinSoonDays: 0,
      expiringSoonTotal: 0,
      expiringSoonDays: 30,
    }),
    lowStock: async () => ({
      data: [],
      page: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
    }),
    setThreshold: never,
    // --- end wave 3 ---
    shopAccess: async () => ({
      role: 'OWNER',
      owner: true,
      stockCorrection: { canCreate: true, canApprove: true },
    }),
    shopCapabilities: async () => ({ features: { retailPricing: true } }),
    shopSchemaFull: async () => ({
      verticalId: 'grocery',
      entities: { inventory: { fields: [] } },
    }),
    packagingUnits: async () => UNITS,
    hsnGstRates: async (hsn: string) => ({
      hsn,
      rates: [{ gstRate: 5, cgst: 2.5, sgst: 2.5 }],
      known: true,
    }),
    searchVendors: async () => [],
    vendor: never,
    createVendor: never,
    suggestProducts: async () => [],
    productsByBarcode: async () => [],
    lastInventory: async () => null,
    previewPurchase: never,
    addStock: never,
    parseBillPhotos: never,
    entryEstimates: async () => ({ estimates: [], total: 0, page: 0, size: 20, totalPages: 0 }),
    entryEstimate: never,
    saveEntryEstimate: never,
    lockEntryEstimate: never,
    discardEntryEstimate: async () => undefined,
    markEntryEstimateConverted: never,
    corrections: async () => ({
      corrections: [],
      page: { page: 0, size: 30, totalItems: 0, totalPages: 0 },
    }),
    createCorrection: never,
    approveCorrectionLine: never,
    rejectCorrectionLine: never,
    barcodes: async () => [],
    generateBarcodes: never,
    attachBarcode: never,
    deleteBarcodes: never,
    requestBarcodeDelete: never,
    rejectBarcodeDelete: never,
    restock: never,
    // --- wave 6: team, plan and profile ---
    shopMembers: async () => [],
    shopInvitations: async () => [],
    sendInvitation: never,
    joinRequests: async () => [],
    processJoinRequest: never,
    myInvitations: async () => [],
    acceptInvitation: never,
    planStatus: never,
    plans: async () => [],
    entitlements: async () => ({ features: [] }),
    addOnOptions: async () => [],
    referralSummary: never,
    referralRewards: async () => ({ pendingAmount: 0, creditedAmount: 0, rewards: [] }),
    wallet: async () => ({
      availableBalance: 0,
      reservedBalance: 0,
      outstandingClawback: 0,
      entries: [],
    }),
    activeShop: never,
    updateActiveShop: never,
    // --- wave 2: sales ---
    invoiceSettings: async () => ({ defaultPrinterType: 'NORMAL' }),
    sales: async () => ({ purchases: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    vendorBills: async () => ({
      invoices: [],
      page: { page: 0, size: 20, totalItems: 0, totalPages: 0 },
    }),
    vendorBill: never,
    lotsByIds: async () => [],
    customerReturns: async () => ({ refunds: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    returnToCustomer: never,
    creditNotePdf: (id: string) => ({ url: `https://api.test/refund/${id}/pdf`, headers: {} }),
    vendorReturns: async () => ({ returns: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    returnToVendor: never,
    debitNotePdf: (id: string) => ({
      url: `https://api.test/vendor-purchase-returns/${id}/pdf`,
      headers: {},
    }),
    sellEstimates: async () => ({ estimates: [], page: 0, size: 20, total: 0, totalPages: 0 }),
    sellEstimate: never,
    createSellEstimate: never,
    lockSellEstimate: never,
    convertSellEstimate: never,
    discardSellEstimate: async () => undefined,
    updatePrices: never,
    // --- wave 4: reports and accounting ---
    planEntitlements: async () => ({
      planCode: 'STARTER',
      features: ['ACCOUNTING', 'SALARY', 'BIOMETRIC_ATTENDANCE', 'CAFE_QR_ORDERING'],
      enforcement: 'ENFORCE',
      expiresAt: null,
    }),
    analyticsSales: never,
    analyticsProfit: never,
    analyticsInventory: never,
    analyticsVendors: never,
    analyticsCustomers: never,
    analyticsProducts: never,
    misMoney: never,
    misSales: never,
    misStock: never,
    misFile: (report: string, _q: unknown, kind: string) => ({
      url: `https://api.test/mis/${report}/${kind}`,
      headers: {},
    }),
    accountingTrialBalance: never,
    accountingJournals: never,
    accountingJournal: never,
    accountingLedger: never,
    gstr1: never,
    gstr2: never,
    gstr3b: never,
    gstFile: (kind: string, period: string) => ({
      url: `https://api.test/taxation/${kind}?period=${period}`,
      headers: {},
    }),
    // wave 5: staff (HR) — empty shop by default
    employees: async () => ({
      items: [],
      page: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
    }),
    employee: never,
    createEmployee: never,
    updateEmployee: never,
    exitEmployee: never,
    requestEmployeeProfile: never,
    hrJoinRequests: async () => ({
      items: [],
      pendingCount: 0,
      page: 0,
      size: 50,
      totalItems: 0,
      totalPages: 0,
    }),
    joinRequest: never,
    approveJoinRequest: never,
    rejectJoinRequest: never,
    profileChanges: async () => [],
    decideProfileChange: never,
    attendanceDaily: async () => ({ date: '2026-12-31', locked: false, rows: [] }),
    saveAttendance: never,
    markUnmarkedPresent: never,
    attendanceRequests: async () => ({ items: [], page: 0, size: 50, totalItems: 0, pending: 0 }),
    approveAttendanceRequest: never,
    rejectAttendanceRequest: never,
    leaveRequests: async () => ({
      items: [],
      page: { page: 0, size: 100, totalItems: 0, totalPages: 0 },
    }),
    previewLeave: never,
    recordLeave: never,
    decideLeave: never,
    leaveBalances: async () => [],
    leaveTypes: async () => [],
    addLeaveType: never,
    updateLeaveType: never,
    payrollRuns: async () => [],
    startPayrollRun: never,
    payrollRun: never,
    recalculatePayrollRun: never,
    finalisePayrollRun: never,
    paySalaries: never,
    undoSalaryPayment: never,
    payslipPdf: (runId: string, lineId: string) => ({
      url: `https://api.test/hr/payroll-runs/${runId}/lines/${lineId}/payslip`,
      headers: {},
    }),
    advances: async () => [],
    giveAdvance: never,
    notices: async () => ({ items: [], page: 0, size: 50, totalItems: 0 }),
    noticeRecipients: async () => [],
    sendNotice: never,
    hrSettings: never,
    holidays: async () => [],
    addHoliday: never,
    updateHoliday: never,
    deleteHoliday: never,
    ...CAFE_FAKES,
    // --- parity: sales ---
    openBills: async () => [],
    setBillCharges: never,
    cashChange: async () => null,
    pricing: never,
    updatePricing: never,
    previewVendorBillAmend: never,
    amendVendorBill: never,
    // --- end parity: sales ---
    // --- parity: search and products ---
    searchFields: async () => ({ fields: [], defaultSort: null }),
    searchProducts: async () => ({
      data: [],
      page: { page: 0, size: 20, totalItems: 0, totalPages: 0 },
      facets: {},
      appliedSort: null,
    }),
    searchValues: async () => [],
    updateProduct: never,
    // --- end parity: search and products ---
    // --- parity: setup ---
    ...SETUP_FAKES,
    // --- end parity: setup ---
    // --- parity: reports ---
    salesChart: never,
    profitChart: never,
    stockAnalytics: never,
    stockAnalyticsItems: never,
    vendorAnalytics: never,
    customerChart: never,
    productChart: never,
    customerBalance: async () => null,
    customerBills: async () => ({ purchases: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    misMoneyRows: never,
    misSalesRows: never,
    misStockRows: never,
    accounts: async () => [],
    createAccount: never,
    updateAccount: never,
    postJournal: never,
    reverseJournal: never,
    openingBalance: async () => null,
    postOpeningBalance: never,
    profitAndLoss: never,
    balanceSheet: never,
    parties: never,
    partyStatement: never,
    // --- end parity: reports ---
    // --- parity: staff ---
    ...STAFF_PARITY_FAKES,
    // --- end parity: staff ---
    ...overrides,
  };
  const client = {} as Record<string, unknown>;
  for (const [key, impl] of Object.entries(base)) {
    client[key] = vi.fn(impl as (...args: unknown[]) => unknown);
  }
  return client as unknown as FakeClient;
}

export function fakeSession(state: SessionState): SessionController & {
  [K in
    | 'signIn'
    | 'signOut'
    | 'showShops'
    | 'chooseShop'
    | 'keepCurrentShop'
    | 'sessionEnded']: ReturnType<typeof vi.fn>;
} {
  return {
    state: () => state,
    subscribe: () => () => undefined,
    token: () => 'tok',
    shopId: () => SHOP.shopId,
    start: async () => undefined,
    signIn: vi.fn(async () => undefined),
    chooseShop: vi.fn(async () => undefined),
    showShops: vi.fn(async () => undefined),
    keepCurrentShop: vi.fn<() => void>(),
    signOut: vi.fn(async () => undefined),
    sessionEnded: vi.fn<() => void>(),
  };
}

export interface HarnessOptions {
  client?: FakeClient;
  state?: SessionState;
  scheme?: ColorScheme;
  /** Wrap in the shop's bill (screens under the signed-in navigator). */
  bill?: boolean;
  services?: Partial<Services>;
  /** A bill id already stored for the shop. */
  openBill?: string;
  drafts?: DraftStorage;
}

export interface Rendered extends RenderResult {
  client: FakeClient;
  session: ReturnType<typeof fakeSession>;
  services: Services;
  storage: ReturnType<typeof memoryStorage>;
}

export function renderScreen(ui: ReactElement, options: HarnessOptions = {}): Rendered {
  const client = options.client ?? fakeClient();
  const state: SessionState = options.state ?? { phase: 'ready', user: USER, shop: SHOP };
  const session = fakeSession(state);
  const storage = memoryStorage(
    options.openBill ? { [`sk.bill.${SHOP.shopId}`]: options.openBill } : {},
  );
  const services: Services = {
    client: client as unknown as ShopClient,
    session,
    store: createSessionStore(storage),
    invoices: {
      share: vi.fn(async () => undefined),
      shareFile: vi.fn(async () => undefined),
      sharePdf: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    },
    drafts: options.drafts ?? memoryDraftStorage(),
    openUrl: vi.fn(),
    webUrl: 'https://stockkart.co.in',
    googleSignIn: null,
    appVersion: '0.1.0',
    punchKeys: memoryPunchKeys(),
    ...options.services,
  };
  const shop = state.phase === 'ready' ? state.shop : SHOP;
  const tree = (
    <ThemeContext.Provider value={staticTheme(options.scheme ?? 'light')}>
      <ServicesProvider value={services}>
        {options.bill === false ? (
          ui
        ) : (
          <ShopDataProvider shop={shop}>
            <BillProvider shop={shop}>
              <StockDraftProvider shopId={shop.shopId}>{ui}</StockDraftProvider>
            </BillProvider>
          </ShopDataProvider>
        )}
      </ServicesProvider>
    </ThemeContext.Provider>
  );
  const result: RenderResult = render(tree);
  return { ...result, client, session, services, storage };
}
