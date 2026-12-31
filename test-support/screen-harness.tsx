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
    // wave 5: staff (HR) — empty shop by default
    planEntitlements: async () => ({
      planCode: 'STARTER',
      features: ['SALARY', 'BIOMETRIC_ATTENDANCE'],
      enforcement: 'LOG_ONLY',
      expiresAt: null,
    }),
    employees: async () => ({
      items: [],
      page: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
    }),
    employee: never,
    createEmployee: never,
    updateEmployee: never,
    exitEmployee: never,
    requestEmployeeProfile: never,
    joinRequests: async () => ({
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
      sharePdf: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    },
    drafts: options.drafts ?? memoryDraftStorage(),
    openUrl: vi.fn(),
    webUrl: 'https://stockkart.co.in',
    googleSignIn: null,
    appVersion: '0.1.0',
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
