/**
 * Parity: reports, analytics and accounting. The request and response types the charts, the
 * drill-downs, the full MIS rows, the accounting writes and the GST line lists read. Field names
 * are copied from the Java DTOs on inventory-api `origin/main` (2fdc0593); the web mirrors are
 * `core/analytics/src/model/types.ts`, `core/mis/src/model/types.ts`,
 * `core/accounting/src/model/types.ts`, `core/taxation/src/model/types.ts` and
 * `core/credit/src/model/types.ts`. Money is a JSON number; days are `yyyy-MM-dd`.
 */
import type {
  AccountType,
  AnalyticsPeriodQuery,
  JournalEntry,
  JournalSource,
  MisMoneyFilter,
  NormalBalance,
} from './contracts';

// --- analytics -----------------------------------------------------------------------------------

export type Granularity = 'hour' | 'day' | 'week' | 'month';
export type SalesGroupBy = 'product' | 'company';
export type ProfitGroupBy = 'product' | 'businessType';

/** `GET /analytics/sales`. `groupBy` is always sent: without it the server builds three lists. */
export interface SalesChartQuery extends AnalyticsPeriodQuery {
  groupBy: SalesGroupBy;
  timeSeries?: Granularity;
  topN?: number;
  compare?: boolean;
}

export interface RevenueTotals {
  totalRevenue: number;
  totalPurchases: number;
  averageOrderValue: number;
  totalTax: number;
  totalDiscount: number;
}

export interface SalesGroupRow {
  groupKey?: string | null;
  totalQuantitySold: number;
  totalRevenue: number;
  numberOfSales: number;
}

/** A bucket of the sales trend; `period` is `2026-10-01T05:00`, `2026-10-01`, `2026-09-28_week` or `2026-10`. */
export interface SalesTimePoint {
  period: string;
  revenue: number;
  purchaseCount: number;
  averageOrderValue: number;
}

export interface SalesChartData {
  summary: RevenueTotals;
  topProducts?: Array<{
    inventoryId: string;
    productName: string;
    companyName?: string | null;
    totalQuantitySold: number;
    totalRevenue: number;
    numberOfSales: number;
  }> | null;
  salesByProduct?: SalesGroupRow[] | null;
  salesByCompany?: SalesGroupRow[] | null;
  timeSeries?: SalesTimePoint[] | null;
  periodComparison?: {
    previousPeriod?: RevenueTotals | null;
    revenueChangePercent?: number | null;
    purchaseCountChangePercent?: number | null;
    aovChangePercent?: number | null;
  } | null;
}

export interface ProfitChartQuery extends AnalyticsPeriodQuery {
  groupBy: ProfitGroupBy;
  timeSeries?: Granularity;
  lowMarginThreshold?: number;
}

export interface ProfitGroupRow {
  groupKey?: string | null;
  totalQuantitySold: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  marginPercent: number;
  numberOfSales: number;
}

export interface ProfitProductRow {
  inventoryId: string;
  productName: string;
  companyName?: string | null;
  totalQuantitySold: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  marginPercent: number;
  numberOfSales?: number | null;
}

/** Measured against MRP, not the bill discount (`ProfitAnalyticsUtils`). */
export interface DiscountImpact {
  totalDiscountGiven: number;
  totalRevenueWithDiscount: number;
  estimatedRevenueWithoutDiscount: number;
  revenueLostToDiscount: number;
  discountPercentOfRevenue: number;
  totalItemsWithDiscount: number;
  totalItemsSold: number;
  averageDiscountPerItem: number;
}

export interface CostPricePoint {
  period: string;
  averageCostPrice: number;
  averagePriceToRetail: number;
  averageMargin: number;
  averageMarginPercent: number;
  totalItemsSold: number;
}

export interface ProfitChartData {
  totalRevenue: number;
  totalCost: number;
  totalGrossProfit: number;
  overallMarginPercent: number;
  totalItemsSold: number;
  totalPurchases: number;
  lowMarginProducts?: ProfitProductRow[] | null;
  profitByProduct?: ProfitGroupRow[] | null;
  profitByBusinessType?: ProfitGroupRow[] | null;
  discountImpact?: DiscountImpact | null;
  costPriceTrends?: CostPricePoint[] | null;
  meta?: { lowMarginThreshold?: number } | null;
}

/** The stock lists the server pages (`/analytics/inventory/items`). */
export type StockPagedList = 'lowStockItems' | 'notSellingItems' | 'deadStockItems' | 'allItems';
export type StockList = StockPagedList | 'expiringSoonItems' | 'expiredItems';

/** Left out = the server's own rule (low stock below 20% of what was received). */
export interface StockThresholds {
  /** Units, not a percentage (`InventoryAnalyticsUtils`). */
  lowStockThreshold?: number;
  deadStockDays?: number;
  expiringSoonDays?: number;
}

export interface StockAnalyticsRow {
  inventoryId: string;
  productName: string;
  companyName?: string | null;
  barcode?: string | null;
  location?: string | null;
  receivedCount?: number | null;
  soldCount?: number | null;
  currentCount: number;
  stockPercentage?: number | null;
  daysSinceReceived?: number | null;
  daysUntilExpiry?: number | null;
  turnoverRatio?: number | null;
  costValue?: number | null;
  retailValue?: number | null;
  potentialProfit?: number | null;
  marginPercent?: number | null;
  receivedDate?: string | null;
  expiryDate?: string | null;
  lastSoldDate?: string | null;
}

export interface StockAnalytics {
  summary: {
    totalProducts: number;
    lowStockProducts: number;
    expiredProducts: number;
    expiringSoonProducts: number;
    deadStockProducts: number;
    totalCostValue: number;
    totalRetailValue: number;
    totalPotentialProfit: number;
    averageTurnoverRatio?: number | null;
    averageStockPercentage?: number | null;
  };
  lowStockItems?: StockAnalyticsRow[] | null;
  notSellingItems?: StockAnalyticsRow[] | null;
  deadStockItems?: StockAnalyticsRow[] | null;
  expiringSoonItems?: StockAnalyticsRow[] | null;
  expiredItems?: StockAnalyticsRow[] | null;
  listTotals?: Partial<Record<StockPagedList, number>> | null;
  meta?: {
    totalItems?: number;
    expiringSoonDays?: number;
    lowStockThreshold?: number | null;
    deadStockDays?: number;
  } | null;
}

export interface StockItemsQuery extends StockThresholds {
  list: StockPagedList;
  /** 0-based. */
  page: number;
}

export interface StockItemsPage {
  list: StockPagedList;
  items: StockAnalyticsRow[];
  page: number;
  size: number;
  total: number;
}

export type VendorLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface VendorAnalyticsFull {
  totalVendors: number;
  totalInventoryValue: number;
  totalRevenue: number;
  totalExpiredStockValue: number;
  topVendorRevenuePercentage?: number | null;
  top3VendorRevenuePercentage?: number | null;
  mostDependentVendorName?: string | null;
  vendorRevenueAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    totalRevenue: number;
    totalCost: number;
    grossProfit: number;
    marginPercent: number;
    totalItemsSold: number;
    totalPurchases: number;
  }> | null;
  vendorStockAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    totalInventoryReceived: number;
    totalQuantitySold: number;
    totalUnsoldStock: number;
    totalExpiredStock: number;
    sellThroughPercentage: number;
    revenueGenerated: number;
    unsoldStockValue: number;
    expiredStockValue: number;
    numberOfProducts: number;
    numberOfLots: number;
  }> | null;
  vendorPerformanceAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    averageDaysInStock: number;
    fastMovingItemsPercentage: number;
    deadStockValue: number;
    expiredStockValue: number;
    expiryLossPercentage: number;
    totalExpiredItems: number;
    totalDeadStockItems: number;
    riskLevel?: VendorLevel | null;
  }> | null;
  vendorDependencyAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    revenuePercentage: number;
    inventoryPercentage: number;
    numberOfProducts: number;
    dependencyLevel?: VendorLevel | null;
  }> | null;
  categoryExpiryAnalytics?: Array<{
    vendorId: string;
    vendorName?: string | null;
    businessType?: string | null;
    totalReceived: number;
    totalExpired: number;
    expiryPercentage: number;
    expiredStockValue: number;
  }> | null;
}

export interface CustomerChartQuery extends AnalyticsPeriodQuery {
  topN?: number;
  /** One exact customer: `topCustomers` then holds only them (or nothing with no bill). */
  customerId?: string;
}

/** Totals are all time; only `purchaseCountInPeriod` follows the dates. */
export interface CustomerAnalyticsRowFull {
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  totalPurchases: number;
  totalRevenue: number;
  averageOrderValue: number;
  purchaseFrequency?: number | null;
  firstPurchaseDate?: string | null;
  lastPurchaseDate?: string | null;
  daysSinceLastPurchase?: number | null;
  isRepeatCustomer?: boolean | null;
  purchaseCountInPeriod?: number | null;
}

export interface CustomerChartData {
  summary: {
    totalCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    newCustomerPercentage?: number | null;
    returningCustomerPercentage?: number | null;
    averagePurchaseFrequency?: number | null;
    averageSpendPerCustomer: number;
    averageCustomerLifetimeValue?: number | null;
  };
  topCustomers?: CustomerAnalyticsRowFull[] | null;
  meta?: { totalPurchases?: number } | null;
}

export interface ProductChartQuery extends AnalyticsPeriodQuery {
  /** The catalog product id (`ProductSuggestion.id`), not a batch id. */
  productId?: string;
  timeSeries?: 'day' | 'week' | 'month';
}

export type BuyerSegment = 'REPEAT' | 'ONE_TIME' | 'WALK_IN';

export interface ProductChartData {
  productId?: string | null;
  productName?: string | null;
  summary?: {
    quantitySold?: number | null;
    revenue?: number | null;
    numberOfBills?: number | null;
    uniqueCustomers?: number | null;
    repeatCustomers?: number | null;
    walkInBills?: number | null;
    averagePrice?: number | null;
    purchaseFrequency?: number | null;
  } | null;
  /** Without a product: the top products, then an "Other (n)" row whose `productId` is null. */
  products?: Array<{
    productId?: string | null;
    name: string;
    quantitySold: number;
    revenue: number;
    numberOfSales: number;
  }> | null;
  buyers?: Array<{
    customerId?: string | null;
    customerName?: string | null;
    timesBought: number;
    quantity: number;
    amountSpent: number;
    lastBoughtAt?: string | null;
  }> | null;
  buyerSplit?: Array<{ segment: BuyerSegment; count: number }> | null;
  timeSeries?: Array<{ period: string; quantity: number; revenue: number }> | null;
}

/** (`CustomerBalanceResponse`) `amount` is never negative; `status` says which way. */
export interface CustomerBalance {
  customerId: string;
  status: 'CLEAR' | 'DUE' | 'ADVANCE';
  amount: number;
}

// --- MIS: every filter and every column of the web tables -----------------------------------------

export interface MisMoneyFullQuery {
  from: string;
  to: string;
  txnTypes?: string[];
  moneyFilter?: Exclude<MisMoneyFilter, 'ALL'>;
  q?: string;
  page?: number;
  size?: number;
}

export interface MisStockRowFull {
  inventoryId: string;
  name: string;
  barcode?: string | null;
  lotId?: string | null;
  onHand: number;
  threshold?: number | null;
  costPrice?: number | null;
  sellPrice?: number | null;
  costValue: number;
  sellValue: number;
  potentialProfit?: number | null;
  lowStock: boolean;
  deadStock: boolean;
  soldCount?: number | null;
}

/** The sales-by-day columns the earlier wave did not read. */
export interface MisSalesRowExtra {
  subTotal?: number | null;
  discount?: number | null;
  cost?: number | null;
  margin?: number | null;
}

// --- accounting ----------------------------------------------------------------------------------

/** (`AccountResponse`) with the two flags the chart of accounts needs. */
export interface AccountFull {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
  system: boolean;
  active: boolean;
}

/** `normalBalance` is left to the server (debit for assets and expenses, credit otherwise). */
export interface CreateAccountRequest {
  code: string;
  name: string;
  type: AccountType;
}

export interface UpdateAccountRequest {
  name?: string;
  active?: boolean;
}

export type PartyType = 'CUSTOMER' | 'VENDOR';

/** One side of a journal line: exactly one of `debit` / `credit`, above 0. */
export interface JournalLineRequest {
  accountCode: string;
  debit?: number;
  credit?: number;
  partyType?: PartyType;
  partyRefId?: string;
  partyDisplayName?: string;
  memo?: string;
}

/** `txnDate` is always sent: the server's default is today in UTC. */
export interface JournalEntryRequest {
  txnDate: string;
  narration?: string;
  lines: JournalLineRequest[];
}

export interface FinancialLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  amount: number;
}

export interface ProfitAndLoss {
  from: string;
  to: string;
  revenueLines: FinancialLine[];
  expenseLines: FinancialLine[];
  totalRevenue: number;
  totalExpense: number;
  netProfit: number;
}

export interface BalanceSheet {
  asOf: string;
  assets: FinancialLine[];
  liabilities: FinancialLine[];
  equity: FinancialLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  /** Profit not yet closed into equity shows here (the server has no such line). */
  imbalance: number;
}

/** (`PartySummaryResponse`) `balance` above 0: the shop owes a vendor / a customer owes the shop. */
export interface PartySummaryRow {
  partyType: PartyType;
  partyRefId: string;
  partyDisplayName?: string | null;
  debitTurnover: number;
  creditTurnover: number;
  balance: number;
  lastTxnDate?: string | null;
  txnCount: number;
}

export interface PartySummaries {
  partyType: PartyType;
  asOf: string;
  parties: PartySummaryRow[];
  totalDebit: number;
  totalCredit: number;
  totalBalance: number;
}

export interface PartyStatementRow {
  id: string;
  journalEntryId: string;
  journalEntryNo: string;
  sourceType: JournalSource;
  txnDate: string;
  accountName: string;
  debit: number;
  credit: number;
  /** The party's running balance after this row. */
  balanceAfter: number;
  narration?: string | null;
}

export interface PartyStatement {
  partyType: PartyType;
  partyRefId: string;
  partyDisplayName?: string | null;
  openingBalance: number;
  closingBalance: number;
  entries: PartyStatementRow[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export type { JournalEntry };

// --- taxes: the line tables ----------------------------------------------------------------------

/** One row of a GST return table: whatever fields that table has, read by name. */
export type GstLine = Record<string, string | number | boolean | null | undefined>;

export interface GstTable {
  summary?: Record<string, number | null | undefined> | null;
  lines?: GstLine[] | null;
}

/** `GET /taxation/gstr1`: every table of the return with its rows. */
export type Gstr1Lines = Partial<
  Record<
    | 'b2b,sez,de'
    | 'b2cl'
    | 'b2cs'
    | 'cdnr'
    | 'cdnur'
    | 'exp'
    | 'at'
    | 'atadj'
    | 'exemp'
    | 'hsn(b2b)'
    | 'hsn(b2c)'
    | 'docs',
    GstTable | null
  >
>;

/** `GET /taxation/gstr2`. */
export type Gstr2Lines = Partial<
  Record<
    | 'b2b'
    | 'b2bur'
    | 'imps'
    | 'impg'
    | 'cdnr'
    | 'cdnur'
    | 'at'
    | 'atadj'
    | 'exemp'
    | 'itcr'
    | 'hsnsum',
    GstTable | null
  >
>;

/** `GET /taxation/gstr3b`: the parts the earlier wave did not read. */
export interface Gstr3bMore {
  section31?: Record<string, number | null | undefined> | null;
  interStateSupplies?: Array<{
    placeOfSupply?: string | null;
    taxableValue?: number | null;
    integratedTax?: number | null;
  }> | null;
  section4?: Record<string, number | null | undefined> | null;
  section5?: Record<string, number | null | undefined> | null;
}
