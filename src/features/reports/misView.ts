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
  MisMoneyRow,
  MisMoneySummary,
  MisSalesReport,
  MisSalesRow,
  MisStockReport,
  MisStockRow,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { shortDate } from '../products/productView';
import type { Figure, ReportItem } from './reportView';

export type MoneySide = 'vendor' | 'customer';

/** The type chips: one type at a time, or all (no `txnTypes` sent). */
export const TXN_TYPES: Record<MoneySide, ReadonlyArray<{ value: string; label: StringId }>> = {
  vendor: [
    { value: 'ALL', label: 'mis.typeAll' },
    { value: 'PURCHASE', label: 'mis.typePurchase' },
    { value: 'PAYMENT', label: 'mis.typePayment' },
    { value: 'RETURN', label: 'mis.typeReturn' },
    { value: 'CREDIT_CHARGE', label: 'mis.typeCharge' },
  ],
  customer: [
    { value: 'ALL', label: 'mis.typeAll' },
    { value: 'SALE', label: 'mis.typeSale' },
    { value: 'COLLECTION', label: 'mis.typeCollection' },
    { value: 'REFUND', label: 'mis.typeRefund' },
    { value: 'CREDIT_CHARGE', label: 'mis.typeCharge' },
  ],
};

/** `txnTypes` for a chip: none for All. */
export function txnTypesFor(chip: string): string[] | undefined {
  return chip === 'ALL' ? undefined : [chip];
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

export function salesFigures(summary: MisSalesReport['summary']): Figure[] {
  return [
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
    fig('cash', 'mis.cash', rupees(summary.cashTotal)),
    fig('online', 'mis.online', rupees(summary.onlineTotal)),
    fig('credit', 'mis.credit', rupees(summary.creditTotal)),
  ];
}

export function salesItem(row: MisSalesRow): ReportItem {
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
    more: [
      fig('net', 'mis.netSales', rupees(row.netSales), t('mis.netLine')),
      fig('gross', 'mis.billsTotal', rupees(row.grandTotal), bills),
      ...(row.refundCount > 0
        ? [
            fig(
              'refunds',
              'mis.refunds',
              rupees(row.refundAmount),
              t('mis.refundCount', { count: count(row.refundCount) }),
            ),
          ]
        : []),
      ...splitFigures(row.cash, row.online, row.credit),
      fig('profit', 'mis.profit', rupees(row.profit)),
    ],
  };
}

export type StockFilter = 'all' | 'low' | 'dead';

export function stockFlags(filter: StockFilter): {
  lowStockOnly?: boolean;
  deadStockOnly?: boolean;
} {
  if (filter === 'low') return { lowStockOnly: true };
  if (filter === 'dead') return { deadStockOnly: true };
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

/** A batch row: the product, how many are left and what they sell for. The lot id stays off. */
export function stockItem(row: MisStockRow): ReportItem {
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
  };
}

/** More pages exist on the server. */
export function hasMore(shown: number, totalItems: number): boolean {
  return shown < totalItems;
}
