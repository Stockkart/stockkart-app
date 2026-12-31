/**
 * History's pure rules: the date chips, which search field the one search box fills, which sales
 * rows are real bills, the words for a status or a payment method, and which PDF layout the phone
 * asks for. No React, no Expo: tested in node.
 */
import type {
  InvoiceSettings,
  PrinterType,
  SaleSearch,
  SaleStatus,
  SaleSummary,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { dateShortText, dateText, dateTimeText, dayShortText, dayText } from '../../lib/dateText';
import { addDays, todayIst } from '../../lib/today';

export type HistoryTab = 'sales' | 'purchases' | 'returns';
export type DateRange = 'today' | 'week' | 'month' | 'all';
export type ReturnSide = 'customer' | 'supplier';

/** The `from`/`to` days (`yyyy-MM-dd`, inclusive) of a date chip. */
export function rangeDays(range: DateRange, today: string): { from?: string; to?: string } {
  switch (range) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: addDays(today, -29), to: today };
    default:
      return {};
  }
}

/**
 * Text that looks like an invoice number (a digit and no space, `INV-0042`, `42`) is searched as
 * the invoice number; anything else as the customer's name, phone, e-mail or address.
 */
export function looksLikeInvoiceNo(text: string): boolean {
  const value = text.trim();
  return value !== '' && /\d/.test(value) && !/\s/.test(value) && !/^[6-9]\d{9}$/.test(value);
}

export function saleSearchOf(text: string, range: DateRange, today: string): SaleSearch {
  const value = text.trim();
  const days = rangeDays(range, today);
  if (value === '') return days;
  return looksLikeInvoiceNo(value) ? { ...days, invoiceNo: value } : { ...days, customer: value };
}

/**
 * The rows Sale history shows: paid or cancelled bills with an invoice number. The search also
 * answers open carts, bills half way through payment and discarded sell estimates (all in the
 * same collection, with no document type on the row), as the web does after paging.
 */
export function shownSales(rows: readonly SaleSummary[]): SaleSummary[] {
  return rows.filter(
    (r) =>
      (r.status === 'COMPLETED' || r.status === 'CANCELLED' || r.status === 'REFUNDED') &&
      Boolean(r.invoiceNo?.trim()),
  );
}

const STATUS: Record<string, StringId> = {
  COMPLETED: 'history.statusPaid',
  CANCELLED: 'history.statusCancelled',
  REFUNDED: 'history.statusReturned',
};

export function saleStatusLabel(status: SaleStatus): string {
  const id = STATUS[status];
  return id ? t(id) : status;
}

const METHOD: Record<string, StringId> = {
  CASH: 'history.methodCash',
  ONLINE: 'history.methodUpi',
  UPI: 'history.methodUpi',
  CREDIT: 'history.methodCredit',
  CARD: 'history.methodCard',
  BANK: 'history.methodBank',
};

/** A payment method in words; a mixed or unknown one as the server wrote it, in title case. */
export function methodLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  const id = METHOD[method.toUpperCase()];
  if (id) return t(id);
  const text = method.replace(/_/g, ' ').toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : null;
}

/** Only a paid bill has an invoice worth sharing (the server would render any). */
export function canShareInvoice(sale: Pick<SaleSummary, 'status'>): boolean {
  return sale.status === 'COMPLETED' || sale.status === 'REFUNDED';
}

/**
 * The layout the phone asks for: the shop's default when it is A4 or the 3-inch receipt, the
 * 3-inch receipt otherwise (a dot-matrix default needs the desktop print bridge, and the receipt
 * reads well in WhatsApp).
 */
export function phonePrinterType(settings: InvoiceSettings | null | undefined): PrinterType {
  return settings?.defaultPrinterType === 'NORMAL' ? 'NORMAL' : 'THERMAL_3INCH';
}

/** `31 Dec, 10:12 am` in India time from an ISO instant; the raw text when it is not one. */
export function dateTimeIst(value: string | null | undefined): string {
  if (!value) return '';
  return dateTimeText(value) || value;
}

/**
 * A day on a list row: `31 Dec` in the current year, `31 Dec 2025` in another one, so a row's
 * detail line stays on one line. Takes a plain day (`2026-12-31`) or a server instant.
 */
export function rowDay(value: string | null | undefined, today: string = todayIst()): string {
  if (!value) return '';
  const plain = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const full = plain ? dayText(value) : dateText(value);
  if (!full) return value;
  const short = plain ? dayShortText(value) : dateShortText(value);
  return full.endsWith(today.slice(0, 4)) && short ? short : full;
}

/** Rows of a later page added after the ones on screen, without repeating any (by `key`). */
export function appendPage<T>(shown: readonly T[], page: readonly T[], key: (row: T) => string) {
  const seen = new Set(shown.map(key));
  return [...shown, ...page.filter((row) => !seen.has(key(row)))];
}
