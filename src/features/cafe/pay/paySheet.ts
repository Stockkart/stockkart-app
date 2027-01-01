/**
 * The pay sheet's rules: a port of the web's `plugins/cafe/src/lib/paySheet.ts`. Pure; every
 * amount shown is the server's, the only arithmetic is the change for cash handed over and the
 * "round off" row that makes the receipt's column meet the bill's own total (as the web does).
 */
import type { CartLine, UpdateBillStatusRequest } from '../../../api/contracts';
import type { CafeBill, CafeTableBoard } from '../../../api/cafeContracts';
import { t, type StringId } from '../../../i18n';
import { rupees, rupeesShort } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';

/** The two tenders the pay sheet takes in one tap. */
export type PayTender = 'CASH' | 'ONLINE';

export const roundMoney = (n: number) => Math.round(n * 100) / 100;

const TENDER_LABEL: Record<PayTender, StringId> = { CASH: 'pay.cash', ONLINE: 'cpay.online' };

export function tenderLabel(tender: PayTender): string {
  return t(TENDER_LABEL[tender]);
}

type BillAmounts = Pick<CafeBill, 'grandTotal' | 'prepaidAmount' | 'amountToCollect'>;

/**
 * What the counter collects on the bill: the API's amount to collect on a bill the guest partly
 * paid from the table, else the bill's total.
 */
export function amountToCollect(bill: BillAmounts): number {
  const toCollect = bill.prepaidAmount != null ? bill.amountToCollect ?? 0 : bill.grandTotal;
  return roundMoney(toCollect ?? 0);
}

/** The request for one tender taking the whole amount. */
export function payPayload(
  purchaseId: string,
  tender: PayTender,
  amount: number,
): UpdateBillStatusRequest {
  const whole = roundMoney(amount);
  return {
    purchaseId,
    status: 'COMPLETED',
    paymentMethod: tender,
    cashAmount: tender === 'CASH' ? whole : 0,
    onlineAmount: tender === 'ONLINE' ? whole : 0,
    creditAmount: 0,
  };
}

/** "₹ 860" for whole rupees, "₹ 195.50" otherwise. */
export function payAmountText(amount: number): string {
  return rupeesShort(roundMoney(amount));
}

/**
 * The message after a payment: "T2 paid ₹ 360 · Cash"; "… · mark Served when the food is out"
 * when the guest keeps the table; "… · KOT sent" after Send & pay; "… · return ₹ 40" for change.
 */
export function paidMessage(
  tableName: string,
  amount: number,
  tender: PayTender,
  extra: { staysTaken?: boolean; sent?: boolean; change?: number } = {},
): string {
  return dotJoin(
    t('cpay.paid', { table: tableName, amount: payAmountText(amount) }),
    tenderLabel(tender),
    extra.staysTaken ? t('cpay.markServed') : null,
    extra.sent ? t('cpay.kotSent') : null,
    extra.change && extra.change > 0
      ? t('cpay.returnChange', { amount: payAmountText(extra.change) })
      : null,
  );
}

/** The board after a payment still holds the bill's guest, paid and not served. */
export function staysTaken(board: CafeTableBoard | null | undefined, purchaseId: string): boolean {
  return (board?.tables ?? []).some((tb) =>
    tb.sessions.some((s) => s.purchaseId === purchaseId && s.paidNotServed === true),
  );
}

export interface PaySheetLine {
  key: string;
  name: string;
  quantity: number;
  amount: number;
  /** Extras and the kitchen note, small under the name; empty when the line has neither. */
  detail: string;
}

type BillItem = Pick<CartLine, 'name' | 'quantity' | 'totalAmount' | 'extras' | 'note'>;

/** The bill's lines as the sheet lists them. */
export function payLines(items: readonly BillItem[] | null | undefined): PaySheetLine[] {
  return (items ?? []).map((item, index) => ({
    key: `line-${index}`,
    name: item.name,
    quantity: item.quantity,
    amount: item.totalAmount ?? 0,
    detail: dotJoin(...(item.extras ?? []).map((extra) => extra.name), item.note?.trim()),
  }));
}

/** Lines the kitchen has not been sent in full, the same test the bill view uses. */
export function unsentCount(
  items:
    | readonly Pick<CartLine, 'quantity' | 'baseQuantity' | 'kotSentQuantity'>[]
    | null
    | undefined,
): number {
  return (items ?? []).filter(
    (item) => (item.kotSentQuantity ?? 0) < (item.baseQuantity ?? item.quantity),
  ).length;
}

/** What the cashier typed in "Cash received"; null when blank or not a sum of money. */
export function parseCash(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return roundMoney(Number(cleaned));
}

/**
 * The quick notes beside "Cash received" for a bill of `amount`: the next round ₹50, ₹100, ₹500
 * and ₹2000 above it, at most three, smallest first (860 → 900, 1000, 2000).
 */
export function cashQuickAmounts(amount: number): number[] {
  const due = roundMoney(amount);
  if (due <= 0) return [];
  const up = (step: number) => Math.ceil(due / step) * step;
  const picks = [up(50), up(100), up(500), up(2000)].filter((n) => n > due);
  return [...new Set(picks)].sort((a, b) => a - b).slice(0, 3);
}

/** Change to hand back for cash received; negative when the cash is short. */
export function changeDue(amount: number, received: number): number {
  return roundMoney(received - roundMoney(amount));
}

export interface BreakdownRow {
  id: string;
  label: string;
  amount: number;
  /** "Total" and "To collect" stand out; the rest are plain. */
  strong?: boolean;
}

/** "2.5" when every taxed line has one rate, else null (the row then has no rate). */
function oneRate(items: CafeBill['items'] | null | undefined, key: 'sgst' | 'cgst'): string | null {
  const rates = new Set(
    (items ?? [])
      .map((item) => item?.[key]?.trim())
      .filter((rate): rate is string => !!rate && Number(rate) > 0),
  );
  return rates.size === 1 ? [...rates][0] : null;
}

const withRate = (kind: string, rate: string | null) =>
  rate ? t('cpay.taxRate', { kind, rate }) : kind;
const some = (n: number | null | undefined) => Math.abs(n ?? 0) >= 0.005;

/**
 * The bill as the pay sheet adds it up, in the payment page's order: subtotal, charges, CGST and
 * SGST (else one Tax row), extra discount, round off, total; then, for a bill the guest partly
 * paid at the table, what was paid and what is left to collect. Rows that are zero are left out.
 */
export function billBreakdown(bill: CafeBill): BreakdownRow[] {
  const rows: BreakdownRow[] = [
    { id: 'subtotal', label: t('cpay.subtotal'), amount: bill.subTotal ?? 0 },
  ];
  if (some(bill.deliveryCharge)) {
    rows.push({ id: 'delivery', label: t('cpay.delivery'), amount: bill.deliveryCharge ?? 0 });
  }
  if (some(bill.otherCharges)) {
    rows.push({ id: 'other', label: t('cpay.otherCharges'), amount: bill.otherCharges ?? 0 });
  }
  const cgst = bill.cgstAmount ?? 0;
  const sgst = bill.sgstAmount ?? 0;
  if (some(cgst) || some(sgst)) {
    if (some(cgst)) {
      rows.push({
        id: 'cgst',
        label: withRate(t('cpay.cgst'), oneRate(bill.items, 'cgst')),
        amount: cgst,
      });
    }
    if (some(sgst)) {
      rows.push({
        id: 'sgst',
        label: withRate(t('cpay.sgst'), oneRate(bill.items, 'sgst')),
        amount: sgst,
      });
    }
    const rest = roundMoney((bill.taxTotal ?? 0) - cgst - sgst);
    if (some(rest)) rows.push({ id: 'otherTax', label: t('cpay.otherTax'), amount: rest });
  } else if (some(bill.taxTotal)) {
    rows.push({ id: 'tax', label: t('cpay.tax'), amount: bill.taxTotal ?? 0 });
  }
  const extra = bill.saleAdditionalDiscountTotal ?? 0;
  if (some(extra)) {
    rows.push({
      id: 'discount',
      label: extra > 0 ? t('cpay.discount') : t('cpay.markup'),
      amount: -extra,
    });
  }
  // Whatever the rows above leave between them and the bill's total, so the column adds up.
  const roundOff = roundMoney(
    (bill.grandTotal ?? 0) - rows.reduce((sum, row) => sum + row.amount, 0),
  );
  if (some(roundOff)) rows.push({ id: 'roundOff', label: t('cpay.roundOff'), amount: roundOff });
  rows.push({ id: 'total', label: t('sell.total'), amount: bill.grandTotal ?? 0, strong: true });
  if (bill.prepaidAmount != null && some(bill.prepaidAmount)) {
    rows.push({ id: 'prepaid', label: t('cpay.paidAtTable'), amount: -(bill.prepaidAmount ?? 0) });
    rows.push({
      id: 'toCollect',
      label: t('cpay.toCollect'),
      amount: bill.amountToCollect ?? 0,
      strong: true,
    });
  }
  return rows;
}

/** "₹ 42.86", "−₹ 5.00": always two decimals, so a column of money lines up. */
export function breakdownAmountText(amount: number): string {
  const rounded = roundMoney(amount);
  const text = rupees(Math.abs(rounded));
  return rounded < 0 ? `−${text}` : text;
}

/** "9 items · incl. ₹ 40.96 GST": the line that opens the receipt. */
export function summaryText(bill: Pick<CafeBill, 'items' | 'taxTotal'>): string {
  const count = (bill.items ?? []).reduce((sum, line) => sum + line.quantity, 0);
  return dotJoin(
    t('cafe.items', { count }),
    (bill.taxTotal ?? 0) > 0 ? t('cpay.inclGst', { amount: rupees(bill.taxTotal) }) : null,
  );
}
