/**
 * The facts of one batch as label / value rows for the product detail, in the order a shopkeeper
 * reads them. A field the server did not send (cost for a role that may not see it, expiry on a
 * grocery item) is left out rather than shown empty. Pure.
 */
import type { InventoryItem } from '../../api/contracts';
import { t } from '../../i18n';
import { count, rupees } from '../../lib/money';

export interface DetailRow {
  label: string;
  value: string;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

/** `2027-03-31` or an ISO instant → `31 Mar 2027`; anything else as sent. */
export function shortDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const month = months[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : value;
}

/** GST as one rate: CGST + SGST (`9` + `9` → `18%`). */
export function gstRate(item: Pick<InventoryItem, 'cgst' | 'sgst'>): string | null {
  const c = Number(item.cgst);
  const s = Number(item.sgst);
  if (!Number.isFinite(c) || !Number.isFinite(s) || (item.cgst == null && item.sgst == null)) {
    return null;
  }
  const total = Math.round((c + s) * 100) / 100;
  return `${total}%`;
}

export function detailRows(item: InventoryItem): DetailRow[] {
  const vertical = item.verticalFields ?? {};
  const expiry = text(item.expiryDate) ?? text(vertical['expiryDate']);
  const batch = text(item.batchNo) ?? text(vertical['batchNo']);
  const rows: Array<DetailRow | null> = [
    { label: t('product.inStock'), value: count(item.availableCount ?? item.currentCount) },
    { label: t('product.sellingPrice'), value: rupees(item.priceToRetail) },
    item.maximumRetailPrice != null
      ? { label: t('product.mrp'), value: rupees(item.maximumRetailPrice) }
      : null,
    item.costPrice != null ? { label: t('product.cost'), value: rupees(item.costPrice) } : null,
    text(item.companyName)
      ? { label: t('product.company'), value: String(item.companyName) }
      : null,
    text(item.barcode) ? { label: t('product.barcode'), value: String(item.barcode) } : null,
    batch ? { label: t('product.batch'), value: batch } : null,
    expiry ? { label: t('product.expiry'), value: shortDate(expiry) } : null,
    text(item.location) ? { label: t('product.location'), value: String(item.location) } : null,
    text(item.hsn) ? { label: t('product.hsn'), value: String(item.hsn) } : null,
    gstRate(item) ? { label: t('product.gst'), value: gstRate(item) as string } : null,
  ];
  return rows.filter((row): row is DetailRow => row !== null);
}

/** "12 in stock" from the batch's available (else current) count. */
export function stockLine(item: Pick<InventoryItem, 'availableCount' | 'currentCount'>): string {
  const left = item.availableCount ?? item.currentCount ?? 0;
  return t('product.inStockLine', { count: count(left) });
}
