/**
 * Parity: reports, analytics and accounting. The calls the charts, the drill-downs, the full MIS
 * rows, the accounting writes and Profit & loss / Balance sheet make, part of {@link ShopClient}
 * (`shopClient.ts` spreads them in), kept in their own file so the areas merge cleanly.
 *
 * Server facts (inventory-api `origin/main`, 2fdc0593):
 * - Every `/analytics/*` GET is a heavy request: 3 run at once, the next ones wait and then get
 *   503 with `Retry-After`. Each call here asks for one group and a small top-N, never the
 *   server's "everything" default (no `groupBy` builds three lists; `includeAll` has no cap).
 * - Accounting has no role check on the server and none on the web: the `accounting` module and
 *   the plan's `ACCOUNTING` feature are the whole gate, for reads and writes alike.
 * - `POST /accounting/journal-entries` has no idempotency key: it is never retried here.
 *   `POST /accounting/opening-balances` has a fixed key on the server (`sourceId "opening"`), so a
 *   second post answers the first entry unchanged, even after that entry was reversed.
 * - `GET /credit/customers/{id}/balance` answers 402 `FEATURE_NOT_IN_PLAN` on a plan without
 *   credit balances; that is "nothing to show", not a failure.
 *
 * Pure apart from the injected call: no Expo or React Native import.
 */
import type {
  JournalEntry,
  MisMoneyReport,
  MisSalesReport,
  MisStockReport,
  SalePage,
} from './contracts';
import type {
  AccountFull,
  BalanceSheet,
  CreateAccountRequest,
  CustomerBalance,
  CustomerChartData,
  CustomerChartQuery,
  JournalEntryRequest,
  MisMoneyFullQuery,
  PartyStatement,
  PartySummaries,
  PartyType,
  ProductChartData,
  ProductChartQuery,
  ProfitAndLoss,
  ProfitChartData,
  ProfitChartQuery,
  SalesChartData,
  SalesChartQuery,
  StockAnalytics,
  StockItemsPage,
  StockItemsQuery,
  StockThresholds,
  UpdateAccountRequest,
  VendorAnalyticsFull,
} from './reportsContracts';
import { isServerRefusal, type HttpMethod } from './transport';

/** Rows of one stock list per call (the server allows 1 to 200). */
export const STOCK_LIST_SIZE = 20;
/** Bills of one customer per page. */
export const CUSTOMER_BILLS_SIZE = 20;
/** Party statement rows per page (the server's own default). */
export const STATEMENT_PAGE_SIZE = 50;
/** MIS rows per page (the server caps a page at 200). */
const MIS_SIZE = 50;

export interface ReportsCalls {
  // analytics
  salesChart(q: SalesChartQuery): Promise<SalesChartData>;
  profitChart(q: ProfitChartQuery): Promise<ProfitChartData>;
  stockAnalytics(q?: StockThresholds): Promise<StockAnalytics>;
  /** "Show more" of one stock list; every page rescans the shop's lots on the server. */
  stockAnalyticsItems(q: StockItemsQuery): Promise<StockItemsPage>;
  vendorAnalytics(q: { startDate: string; endDate: string }): Promise<VendorAnalyticsFull>;
  customerChart(q: CustomerChartQuery): Promise<CustomerChartData>;
  productChart(q: ProductChartQuery): Promise<ProductChartData>;
  /** One customer's open balance; null when the plan has no credit balances. */
  customerBalance(customerId: string): Promise<CustomerBalance | null>;
  /** `GET /purchases/search?customerId=`: one customer's bills in the days; `page` is 1-based. */
  customerBills(
    customerId: string,
    days: { from: string; to: string },
    page?: number,
  ): Promise<SalePage>;
  // MIS with every web filter
  misMoneyRows(side: 'vendor' | 'customer', q: MisMoneyFullQuery): Promise<MisMoneyReport>;
  misSalesRows(q: { from: string; to: string; page?: number }): Promise<MisSalesReport>;
  misStockRows(q: {
    q?: string;
    lowStockOnly?: boolean;
    deadStockOnly?: boolean;
    page?: number;
  }): Promise<MisStockReport>;
  // accounting
  accounts(): Promise<AccountFull[]>;
  createAccount(body: CreateAccountRequest): Promise<AccountFull>;
  updateAccount(id: string, body: UpdateAccountRequest): Promise<AccountFull>;
  /** A manual entry. Never retried: the server has no idempotency key for it. */
  postJournal(body: JournalEntryRequest): Promise<JournalEntry>;
  /** Answers the new reversal entry. */
  reverseJournal(id: string, reason?: string): Promise<JournalEntry>;
  /** The opening-balance entry, or null when none was ever posted. */
  openingBalance(): Promise<JournalEntry | null>;
  postOpeningBalance(body: JournalEntryRequest): Promise<JournalEntry>;
  profitAndLoss(from: string, to: string): Promise<ProfitAndLoss>;
  balanceSheet(asOf: string): Promise<BalanceSheet>;
  parties(type: PartyType): Promise<PartySummaries>;
  partyStatement(type: PartyType, partyRefId: string, page?: number): Promise<PartyStatement>;
}

export interface ReportsDeps {
  /** A signed-in call (a 401 ends the session). */
  call<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

type Value = string | number | boolean | null | undefined | readonly string[];

/** `a=1&b=x%20y`: empty values, `false` flags and empty lists left out; lists joined with `,`. */
export function reportQuery(params: Record<string, Value>): string {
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

/** A whole number at least 1, or nothing (a threshold the user left empty). */
function whole(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : undefined;
}

function thresholds(q: StockThresholds | undefined): Record<string, Value> {
  return {
    lowStockThreshold: whole(q?.lowStockThreshold),
    deadStockDays: whole(q?.deadStockDays),
    expiringSoonDays: whole(q?.expiringSoonDays),
  };
}

export function createReportsCalls({ call }: ReportsDeps): ReportsCalls {
  const enc = encodeURIComponent;
  return {
    salesChart: ({ startDate, endDate, groupBy, timeSeries, topN = 10, compare = false }) =>
      call<SalesChartData>(
        'GET',
        `/analytics/sales?${reportQuery({
          startDate,
          endDate,
          groupBy,
          timeSeries,
          topN: Math.min(Math.max(1, topN), 20),
          compare,
        })}`,
      ),
    profitChart: ({ startDate, endDate, groupBy, timeSeries, lowMarginThreshold }) =>
      call<ProfitChartData>(
        'GET',
        `/analytics/profit?${reportQuery({
          startDate,
          endDate,
          groupBy,
          timeSeries,
          lowMarginThreshold: whole(lowMarginThreshold),
        })}`,
      ),
    stockAnalytics: (q) =>
      call<StockAnalytics>(
        'GET',
        `/analytics/inventory?${reportQuery({ ...thresholds(q), listLimit: STOCK_LIST_SIZE })}`,
      ),
    stockAnalyticsItems: ({ list, page, ...rest }) =>
      call<StockItemsPage>(
        'GET',
        `/analytics/inventory/items?${reportQuery({
          list,
          page: String(Math.max(0, page)),
          size: STOCK_LIST_SIZE,
          ...thresholds(rest),
        })}`,
      ),
    vendorAnalytics: ({ startDate, endDate }) =>
      call<VendorAnalyticsFull>('GET', `/analytics/vendors?${reportQuery({ startDate, endDate })}`),
    customerChart: ({ startDate, endDate, topN = 10, customerId }) =>
      call<CustomerChartData>(
        'GET',
        `/analytics/customers?${reportQuery({
          startDate,
          endDate,
          topN: Math.min(Math.max(1, topN), 20),
          customerId,
        })}`,
      ),
    productChart: ({ startDate, endDate, productId, timeSeries }) =>
      call<ProductChartData>(
        'GET',
        `/analytics/products?${reportQuery({
          startDate,
          endDate,
          productId,
          timeSeries: productId ? timeSeries : undefined,
        })}`,
      ),
    async customerBalance(customerId) {
      try {
        return await call<CustomerBalance>('GET', `/credit/customers/${enc(customerId)}/balance`);
      } catch (error) {
        if (isServerRefusal(error) && error.status === 402) return null;
        throw error;
      }
    },
    customerBills: (customerId, days, page = 1) =>
      call<SalePage>(
        'GET',
        `/purchases/search?${reportQuery({
          page,
          limit: CUSTOMER_BILLS_SIZE,
          from: days.from,
          to: days.to,
          customerId,
        })}`,
      ),
    misMoneyRows: (side, { page = 0, size = MIS_SIZE, ...filters }) =>
      call<MisMoneyReport>(
        'GET',
        `/mis/${side}-money?${reportQuery({ ...filters, page: String(page), size })}`,
      ),
    misSalesRows: ({ from, to, page = 0 }) =>
      call<MisSalesReport>(
        'GET',
        `/mis/sales?${reportQuery({ from, to, page: String(page), size: MIS_SIZE })}`,
      ),
    misStockRows: ({ page = 0, ...filters }) =>
      call<MisStockReport>(
        'GET',
        `/mis/stock?${reportQuery({ ...filters, page: String(page), size: MIS_SIZE })}`,
      ),
    async accounts() {
      return (await call<AccountFull[] | null>('GET', '/accounting/accounts')) ?? [];
    },
    createAccount: ({ code, name, type }) =>
      call<AccountFull>('POST', '/accounting/accounts', {
        code: code.trim(),
        name: name.trim(),
        type,
      }),
    updateAccount: (id, body) =>
      call<AccountFull>('PATCH', `/accounting/accounts/${enc(id)}`, {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
      }),
    postJournal: (body) => call<JournalEntry>('POST', '/accounting/journal-entries', body),
    reverseJournal: (id, reason) => {
      const text = (reason ?? '').trim().slice(0, 280);
      return call<JournalEntry>(
        'POST',
        `/accounting/journal-entries/${enc(id)}/reverse`,
        text ? { reason: text } : {},
      );
    },
    async openingBalance() {
      const entry = await call<JournalEntry | null | undefined>(
        'GET',
        '/accounting/opening-balances/status',
      );
      return entry && entry.id ? entry : null;
    },
    postOpeningBalance: (body) => call<JournalEntry>('POST', '/accounting/opening-balances', body),
    profitAndLoss: (from, to) =>
      call<ProfitAndLoss>(
        'GET',
        `/accounting/reports/profit-and-loss?${reportQuery({ from, to })}`,
      ),
    balanceSheet: (asOf) =>
      call<BalanceSheet>('GET', `/accounting/reports/balance-sheet?${reportQuery({ asOf })}`),
    parties: (type) => call<PartySummaries>('GET', `/accounting/parties?type=${type}`),
    partyStatement: (type, partyRefId, page = 0) =>
      call<PartyStatement>(
        'GET',
        `/accounting/parties/${type}/${enc(
          partyRefId,
        )}/statement?page=${page}&size=${STATEMENT_PAGE_SIZE}`,
      ),
  };
}
