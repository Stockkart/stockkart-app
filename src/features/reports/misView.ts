/**
 * MIS on the phone (the web's Vendor Money, Customer MIS with its Sales tab, and Stock pages,
 * `core/mis`). Every number is a server field (`Mis*ReportResponse`). What the phone says about
 * them, from the server code:
 *
 * - The money cards are the period's totals for every party: a search or a type filter narrows
 *   the rows, never the cards (`VendorMoneyMisService` sums before filtering).
 * - "Owed now" is today's balance (`currentBalanceTotal`), whatever the dates. The balance at the
 *   end of a past period has no server total, so the phone does not show one.
 * - `balanceAfter` is per party, so a row shows it as "<party> after this".
 * - Opening rows ("brought forward") are balances, not transactions.
 * - Stock's summary covers the rows the filter keeps, unlike the money cards.
 *
 * Pure: no Expo or React Native import.
 */
import type {
  MisMoneyFilter,
  MisMoneyRow,
  MisMoneySummary,
  MisSalesReport,
  MisSalesRow,
  MisStockReport,
} from '../../api/contracts';
import type { MisSalesRowExtra, MisStockRowFull } from '../../api/reportsContracts';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { dayShortText } from '../../lib/dateText';
import { shortDate } from '../products/productView';
import type { Slice, TrendPoint, TrendSeries } from './charts/Charts';
import { num } from './charts/chartMath';
import { percent, present, type Figure, type ReportItem } from './reportView';

export type MoneySide = 'vendor' | 'customer';

/** The transaction types of each side, in the web's order (its checkboxes). */
export const TXN_TYPES: Record<MoneySide, ReadonlyArray<{ value: string; label: StringId }>> = {
  vendor: [
    { value: 'PURCHASE', label: 'mis.typePurchase' },
    { value: 'PAYMENT', label: 'mis.typePayment' },
    { value: 'RETURN', label: 'mis.typeReturn' },
    { value: 'CREDIT_CHARGE', label: 'mis.typeCharge' },
  ],
  customer: [
    { value: 'SALE', label: 'mis.typeSale' },
    { value: 'COLLECTION', label: 'mis.typeCollection' },
    { value: 'REFUND', label: 'mis.typeRefund' },
    { value: 'CREDIT_CHARGE', label: 'mis.typeCharge' },
  ],
};

/**
 * `txnTypes` for the types ticked: none sent when nothing or everything is ticked (the server
 * then shows every type), else the ticked ones in the side's order.
 */
export function txnTypesFor(side: MoneySide, picked: readonly string[]): string[] | undefined {
  const all = TXN_TYPES[side].map((c) => c.value);
  const kept = all.filter((value) => picked.includes(value));
  return kept.length === 0 || kept.length === all.length ? undefined : kept;
}

/** Ticks or unticks one type. */
export function toggleType(picked: readonly string[], value: string): string[] {
  return picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value];
}

/** How a row was settled (the web's "Money filter"); All sends nothing. */
export const MONEY_FILTERS: ReadonlyArray<{ value: MisMoneyFilter; label: StringId }> = [
  { value: 'ALL', label: 'mis.moneyAll' },
  { value: 'HAS_CASH', label: 'mis.moneyCash' },
  { value: 'HAS_ONLINE', label: 'mis.moneyOnline' },
  { value: 'HAS_CREDIT', label: 'mis.moneyCredit' },
  { value: 'FULLY_PAID', label: 'mis.moneyPaid' },
  { value: 'MIXED', label: 'mis.moneyMixed' },
];

export function moneyFilterFor(value: MisMoneyFilter): Exclude<MisMoneyFilter, 'ALL'> | undefined {
  return value === 'ALL' ? undefined : value;
}

function fig(key: string, label: StringId, value: string, line?: string): Figure {
  return { key, label: t(label), value, ...(line ? { line } : {}) };
}

export function moneyFigures(summary: MisMoneySummary, side: MoneySide): Figure[] {
  const vendor = side === 'vendor';
  return [
    fig(
      'now',
      vendor ? 'mis.youOweNow' : 'mis.owedToYouNow',
      rupees(summary.currentBalanceTotal),
      t('mis.nowLine'),
    ),
    fig(
      'opening',
      vendor ? 'mis.youOwedAtStart' : 'mis.owedToYouAtStart',
      rupees(summary.openingBalanceTotal),
    ),
    fig('total', vendor ? 'mis.purchases' : 'mis.sales', rupees(summary.periodPurchaseOrSaleTotal)),
    fig('cash', 'mis.cash', rupees(summary.periodCashTotal)),
    fig('online', 'mis.online', rupees(summary.periodOnlineTotal)),
    fig('credit', 'mis.credit', rupees(summary.periodCreditTotal)),
  ];
}

/** How one row was settled, in a word: "Cash", "On credit", or "Cash + Online" for a mix. */
export function paidHow(cash: number, online: number, credit: number): string {
  return [
    cash > 0 ? t('mis.cash') : null,
    online > 0 ? t('mis.online') : null,
    credit > 0 ? t('mis.credit') : null,
  ]
    .filter(Boolean)
    .join(' + ');
}

function splitFigures(cash: number, online: number, credit: number): Figure[] {
  return [
    fig('cash', 'mis.cash', rupees(cash)),
    fig('online', 'mis.online', rupees(online)),
    fig('credit', 'mis.credit', rupees(credit)),
  ];
}

export function moneyItem(row: MisMoneyRow, index: number): ReportItem {
  const party = row.partyName?.trim() || t('common.unnamed');
  const key = `${row.txnType}-${row.txnId}-${row.txnDate}-${index}`;
  if (row.opening) {
    return {
      key,
      title: party,
      line: t('mis.broughtForward', { day: shortDate(row.txnDate) }),
      value: rupees(row.balanceAfter),
      muted: true,
    };
  }
  const type = row.txnTypeLabel || row.txnType;
  const how = paidHow(row.cashAmount, row.onlineAmount, row.creditAmount);
  return {
    key,
    title: party,
    line: dotJoin(type, row.refNo, nb(shortDate(row.txnDate))),
    value: rupees(row.totalAmount),
    ...(how ? { valueLine: how } : {}),
    more: [
      fig('amount', 'mis.rowAmount', rupees(row.totalAmount)),
      ...splitFigures(row.cashAmount, row.onlineAmount, row.creditAmount),
      ...(row.againstRefNo ? [fig('against', 'mis.rowAgainst', row.againstRefNo)] : []),
      fig('balance', 'mis.rowBalance', rupees(row.balanceAfter), t('mis.rowBalanceLine')),
    ],
  };
}

/** The period's totals. How the bills were paid is drawn as a bar under this card. */
export function salesFigures(summary: MisSalesReport['summary']): Figure[] {
  const more = summary as MisSalesReport['summary'] & {
    discount?: number | null;
    aov?: number | null;
  };
  return present([
    fig('net', 'mis.netSales', rupees(summary.netSales), t('mis.netLine')),
    fig('gross', 'mis.billsTotal', rupees(summary.gross)),
    fig('profit', 'mis.profit', rupees(summary.profit)),
    fig('bills', 'mis.bills', count(summary.count)),
    fig(
      'refunds',
      'mis.refunds',
      rupees(summary.refundAmount),
      t('mis.refundCount', { count: count(summary.refundCount) }),
    ),
    fig('tax', 'mis.gst', rupees(summary.tax)),
    more.discount != null ? fig('discount', 'mis.discount', rupees(more.discount)) : null,
    more.aov != null ? fig('aov', 'mis.averageBill', rupees(more.aov)) : null,
  ]);
}

export function salesItem(row: MisSalesRow & MisSalesRowExtra): ReportItem {
  const bills = t('mis.billsCount', { count: count(row.orderCount) });
  return {
    key: row.date,
    title: shortDate(row.date),
    line: dotJoin(
      bills,
      row.refundCount > 0
        ? t('mis.refundsOf', { count: count(row.refundCount), amount: rupees(row.refundAmount) })
        : null,
    ),
    value: rupees(row.netSales),
    more: present([
      fig('net', 'mis.netSales', rupees(row.netSales), t('mis.netLine')),
      fig('gross', 'mis.billsTotal', rupees(row.grandTotal), bills),
      row.refundCount > 0
        ? fig(
            'refunds',
            'mis.refunds',
            rupees(row.refundAmount),
            t('mis.refundCount', { count: count(row.refundCount) }),
          )
        : null,
      ...splitFigures(row.cash, row.online, row.credit),
      row.subTotal != null ? fig('subTotal', 'mis.beforeGst', rupees(row.subTotal)) : null,
      fig('tax', 'mis.gst', rupees(row.tax)),
      row.discount != null ? fig('discount', 'mis.discount', rupees(row.discount)) : null,
      row.cost != null ? fig('cost', 'mis.cost', rupees(row.cost)) : null,
      fig('profit', 'mis.profit', rupees(row.profit)),
      row.margin != null ? fig('margin', 'mis.margin', percent(row.margin)) : null,
    ]),
  };
}

/** How the period's bills were paid, from the server's three totals. */
export function paidSlices(summary: MisSalesReport['summary']): Slice[] {
  return [
    {
      key: 'cash',
      label: t('mis.cash'),
      value: num(summary.cashTotal),
      text: rupees(summary.cashTotal),
    },
    {
      key: 'online',
      label: t('mis.online'),
      value: num(summary.onlineTotal),
      text: rupees(summary.onlineTotal),
    },
    {
      key: 'credit',
      label: t('mis.credit'),
      value: num(summary.creditTotal),
      text: rupees(summary.creditTotal),
    },
  ];
}

export const DAY_SERIES = (): TrendSeries[] => [
  { key: 'net', label: t('mis.netSales'), format: rupees },
  { key: 'profit', label: t('mis.profit'), format: rupees },
  { key: 'gross', label: t('mis.billsTotal'), format: rupees },
  { key: 'bills', label: t('mis.bills'), format: count },
];

/** The days loaded so far, oldest first, each with the server's figures for that day. */
export function dayTrend(rows: readonly MisSalesRow[]): TrendPoint[] {
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      key: row.date,
      short: dayShortText(row.date) || row.date,
      long: shortDate(row.date),
      values: {
        net: num(row.netSales),
        profit: num(row.profit),
        gross: num(row.grandTotal),
        bills: num(row.orderCount),
      },
    }));
}

export type StockFilter = 'all' | 'low' | 'dead' | 'both';

/** The web's two tick boxes: low stock only, never sold only, or both at once. */
export function stockFlags(filter: StockFilter): {
  lowStockOnly?: boolean;
  deadStockOnly?: boolean;
} {
  if (filter === 'low') return { lowStockOnly: true };
  if (filter === 'dead') return { deadStockOnly: true };
  if (filter === 'both') return { lowStockOnly: true, deadStockOnly: true };
  return {};
}

export function stockFigures(summary: MisStockReport['summary']): Figure[] {
  return [
    fig('cost', 'mis.costValue', rupees(summary.costValuation)),
    fig('sell', 'mis.sellValue', rupees(summary.sellValuation)),
    fig('profit', 'mis.possibleProfit', rupees(summary.potentialProfit)),
    fig('lots', 'mis.lots', count(summary.lotCount)),
    fig('low', 'mis.lowStock', count(summary.lowStockCount)),
    fig('dead', 'mis.neverSold', count(summary.deadStockCount)),
  ];
}

/** What the stock would bring: its cost and the profit on top, the server's two parts. */
export function stockValueParts(summary: MisStockReport['summary']): Slice[] {
  return [
    {
      key: 'cost',
      label: t('mis.costValue'),
      value: num(summary.costValuation),
      text: rupees(summary.costValuation),
    },
    {
      key: 'profit',
      label: t('mis.possibleProfit'),
      value: num(summary.potentialProfit),
      text: rupees(summary.potentialProfit),
    },
  ];
}

/**
 * A batch row: the product, how many are left and what they sell for; the rest of the web's
 * columns in its sheet. The lot id stays off (a raw code).
 */
export function stockItem(row: MisStockRowFull): ReportItem {
  const flags = [row.lowStock ? t('mis.lowStock') : null, row.deadStock ? t('mis.neverSold') : null]
    .filter(Boolean)
    .join(' · ');
  return {
    key: row.inventoryId,
    title: row.name,
    line: dotJoin(
      t('mis.onHand', { count: count(row.onHand) }),
      t('mis.sellValueOf', { amount: rupees(row.sellValue) }),
    ),
    value: rupees(row.costValue),
    valueLine: t('mis.atCost'),
    ...(flags ? { flag: flags } : {}),
    more: present([
      fig('onHand', 'mis.rowOnHand', count(row.onHand)),
      row.threshold != null ? fig('threshold', 'mis.rowAlertAt', count(row.threshold)) : null,
      row.soldCount != null ? fig('sold', 'mis.rowSold', count(row.soldCount)) : null,
      row.costPrice != null ? fig('costPrice', 'mis.rowCostEach', rupees(row.costPrice)) : null,
      row.sellPrice != null ? fig('sellPrice', 'mis.rowSellEach', rupees(row.sellPrice)) : null,
      fig('cost', 'mis.costValue', rupees(row.costValue)),
      fig('sell', 'mis.sellValue', rupees(row.sellValue)),
      row.potentialProfit != null
        ? fig('profit', 'mis.possibleProfit', rupees(row.potentialProfit))
        : null,
      row.barcode?.trim() ? fig('barcode', 'mis.rowBarcode', row.barcode.trim()) : null,
    ]),
  };
}

/** More pages exist on the server. */
export function hasMore(shown: number, totalItems: number): boolean {
  return shown < totalItems;
}
