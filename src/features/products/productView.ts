/**
 * The facts of one batch as label / value rows for the product detail, in the groups a shopkeeper
 * reads them: stock, prices, details (the desktop's product details in three short cards). A field
 * the server did not send (cost for a role that may not see it, expiry on a grocery item) is left
 * out rather than shown empty. Also the one-line texts a search row shows. Pure.
 */
import type { SchemaField } from '@stockkart/shop-rules';

import type { InventoryItem } from '../../api/contracts';
import { t } from '../../i18n';
import { dateText, dayText } from '../../lib/dateText';
import { count, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';

export interface DetailRow {
  label: string;
  value: string;
  /** A stable key for test ids (`stock`, `alert`, `barcode`…). */
  key: string;
}

export interface DetailSection {
  id: 'stock' | 'prices' | 'details';
  title: string;
  rows: DetailRow[];
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

/** `2027-03-31` or an ISO instant → `31 Mar 2027`; anything else as sent. */
export function shortDate(value: string): string {
  return dayText(value) || value;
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

/** What can be sold now: stock minus what open bills hold, else the stock on the shelf. */
export function stockLeft(item: Pick<InventoryItem, 'availableCount' | 'currentCount'>): number {
  return item.availableCount ?? item.currentCount ?? 0;
}

export function outOfStock(item: Pick<InventoryItem, 'availableCount' | 'currentCount'>): boolean {
  return stockLeft(item) <= 0;
}

/** At or below its alert level (and not sold out), the web's "Low stock". */
export function lowStock(
  item: Pick<InventoryItem, 'availableCount' | 'currentCount' | 'thresholdCount'>,
): boolean {
  const level = item.thresholdCount ?? 0;
  return level > 0 && !outOfStock(item) && stockLeft(item) <= level;
}

/** What the bill charges (the default rate), else the PTR. */
export function sellingPrice(
  item: Pick<InventoryItem, 'sellingPrice' | 'priceToRetail'>,
): number | null {
  return item.sellingPrice ?? item.priceToRetail;
}

export function batchOf(item: InventoryItem): string | null {
  return text(item.batchNo) ?? text(item.verticalFields?.['batchNo']);
}

export function expiryOf(item: InventoryItem): string | null {
  return text(item.expiryDate) ?? text(item.verticalFields?.['expiryDate']);
}

/** "1 × 10 PCS" when a pack holds several units. */
export function packText(item: InventoryItem): string | null {
  const factor = item.unitConversions?.factor ?? item.unitsPerPack ?? null;
  if (factor == null || factor <= 1) return null;
  return t('product.packOf', { count: count(factor), unit: text(item.baseUnit) ?? '' }).trim();
}

const SHOWN_BY_HAND = new Set(['batchNo', 'expiryDate']);

/** A vertical field's value as a row's text (a date as a day, yes/no in words). */
function extraText(item: InventoryItem, field: SchemaField): string | null {
  const raw =
    item.verticalFields?.[field.key] ??
    (item as unknown as Record<string, unknown>)[field.apiKey || field.key];
  if (raw === true || raw === 'yes') return t('product.yes');
  if (raw === false || raw === 'no') return t('product.no');
  const value = text(raw);
  if (!value) return null;
  return field.type === 'date' ? shortDate(value) : value;
}

/**
 * The detail cards. `extras` are the shop's vertical fields kept in the vertical bag (a cafe's
 * ingredient type); batch and expiry have their own rows.
 */
export function detailSections(
  item: InventoryItem,
  extras: readonly SchemaField[] = [],
): DetailSection[] {
  const left = stockLeft(item);
  const shelf = item.currentCount;
  const batch = batchOf(item);
  const expiry = expiryOf(item);
  const selling = sellingPrice(item);

  const stock: Array<DetailRow | null> = [
    { key: 'stock', label: t('product.inStock'), value: count(left) },
    shelf != null && shelf !== left
      ? { key: 'shelf', label: t('product.onShelf'), value: count(shelf) }
      : null,
    item.receivedCount != null
      ? { key: 'received', label: t('product.received'), value: count(item.receivedCount) }
      : null,
    item.soldCount != null
      ? { key: 'sold', label: t('product.sold'), value: count(item.soldCount) }
      : null,
    {
      key: 'alert',
      label: t('product.alertLevel'),
      value:
        item.thresholdCount != null && item.thresholdCount > 0
          ? t('product.alertAt', { count: count(item.thresholdCount) })
          : t('product.alertNone'),
    },
    packText(item)
      ? { key: 'pack', label: t('product.pack'), value: packText(item) as string }
      : null,
  ];

  const prices: Array<DetailRow | null> = [
    { key: 'selling', label: t('product.sellingPrice'), value: rupees(selling) },
    item.maximumRetailPrice != null
      ? { key: 'mrp', label: t('product.mrp'), value: rupees(item.maximumRetailPrice) }
      : null,
    item.costPrice != null
      ? { key: 'cost', label: t('product.cost'), value: rupees(item.costPrice) }
      : null,
    gstRate(item) ? { key: 'gst', label: t('product.gst'), value: gstRate(item) as string } : null,
    item.saleAdditionalDiscount != null && item.saleAdditionalDiscount > 0
      ? {
          key: 'discount',
          label: t('product.saleDiscount'),
          value: `${item.saleAdditionalDiscount}%`,
        }
      : null,
  ];

  const details: Array<DetailRow | null> = [
    text(item.companyName)
      ? { key: 'company', label: t('product.company'), value: String(item.companyName) }
      : null,
    text(item.barcode)
      ? { key: 'barcode', label: t('product.barcode'), value: String(item.barcode) }
      : null,
    batch ? { key: 'batch', label: t('product.batch'), value: batch } : null,
    expiry ? { key: 'expiry', label: t('product.expiry'), value: shortDate(expiry) } : null,
    text(item.location)
      ? { key: 'location', label: t('product.location'), value: String(item.location) }
      : null,
    text(item.hsn) ? { key: 'hsn', label: t('product.hsn'), value: String(item.hsn) } : null,
    ...extras
      .filter((field) => !SHOWN_BY_HAND.has(field.key))
      .map((field) => {
        const value = extraText(item, field);
        return value ? { key: `extra-${field.key}`, label: field.label || field.key, value } : null;
      }),
    item.billingMode === 'BASIC'
      ? { key: 'billing', label: t('product.billing'), value: t('product.billingBasic') }
      : null,
    text(item.purchaseDate)
      ? {
          key: 'purchased',
          label: t('product.purchased'),
          value: dateText(item.purchaseDate) || String(item.purchaseDate),
        }
      : null,
    text(item.createdAt)
      ? {
          key: 'added',
          label: t('product.added'),
          value: dateText(item.createdAt) || String(item.createdAt),
        }
      : null,
    text(item.description)
      ? { key: 'description', label: t('product.description'), value: String(item.description) }
      : null,
  ];

  const keep = (rows: Array<DetailRow | null>) => rows.filter((r): r is DetailRow => r !== null);
  return [
    { id: 'stock' as const, title: t('product.sectionStock'), rows: keep(stock) },
    { id: 'prices' as const, title: t('product.sectionPrices'), rows: keep(prices) },
    { id: 'details' as const, title: t('product.sectionDetails'), rows: keep(details) },
  ].filter((section) => section.rows.length > 0);
}

/** "12 in stock" from the batch's available (else current) count. */
export function stockLine(item: Pick<InventoryItem, 'availableCount' | 'currentCount'>): string {
  return t('product.inStockLine', { count: count(stockLeft(item)) });
}

/** A search row's stock words: "Sold out", "8 in stock, low", "12 in stock". */
export function stockWords(
  item: Pick<InventoryItem, 'availableCount' | 'currentCount' | 'thresholdCount'>,
): string {
  if (outOfStock(item)) return t('product.soldOut');
  return lowStock(item)
    ? t('product.inStockLow', { count: count(stockLeft(item)) })
    : stockLine(item);
}

/**
 * A search row's second line, the desktop card's fields in one breakable line: company, batch,
 * expiry, location, stock.
 */
export function rowLine(item: InventoryItem): string {
  const batch = batchOf(item);
  const expiry = expiryOf(item);
  return dotJoin(
    item.companyName,
    batch ? t('sell.batch', { batch }) : null,
    expiry ? nb(t('product.expiresOn', { date: shortDate(expiry) })) : null,
    text(item.location),
    stockWords(item),
  );
}

/** Under a row's price: the MRP when it is not the selling price. */
export function rowMrp(item: InventoryItem): string | undefined {
  const mrp = item.maximumRetailPrice;
  if (mrp == null || mrp === sellingPrice(item)) return undefined;
  return t('pricing.mrpLine', { price: rupees(mrp) });
}

/** A row of "Other batches": batch, expiry, the day it was bought and stock (the name is the same). */
export function batchRowLabel(item: InventoryItem): string {
  const batch = batchOf(item);
  return batch ? t('sell.batch', { batch }) : t('product.batchUnnamed');
}

export function batchRowLine(item: InventoryItem): string {
  const expiry = expiryOf(item);
  const bought = text(item.purchaseDate);
  return dotJoin(
    expiry ? nb(t('product.expiresOn', { date: shortDate(expiry) })) : null,
    bought ? nb(t('product.boughtOn', { date: dateText(bought) || bought })) : null,
    stockWords(item),
  );
}
