/**
 * Returns' pure rules. A return counts items, never money: the server values the return (taxable
 * value, GST, round off) and answers the amount, and the phone shows that answer after Confirm
 * (inventory-api has no preview for a return).
 *
 * Customer return (`POST /refund`): whole selling units per line, at most what was sold minus what
 * earlier returns of the same line took back (read from `GET /refund?invoiceNo=`; the server
 * checks it again, `RefundService.java:234`).
 *
 * Supplier return (`POST /vendor-purchase-returns`): the server takes base units. The cap and the
 * conversion are the web's (`VendorReturnPage.tsx` `maxReturnableBaseUnits`,
 * `maxReturnableSellUnits`, `sellUnitsToBaseQuantity`), copied here line for line; the server
 * applies the same cap (`VendorPurchaseReturnService.java:769-790`).
 */
import type {
  CustomerReturn,
  CustomerReturnRequest,
  LotDetail,
  ReturnMethod,
  SaleLine,
  SaleSummary,
  VendorBill,
  VendorBillLine,
  VendorReturnRequest,
} from '../../api/contracts';
import { lineItemId } from '../sell/billController';

// --- customer return ---

export interface ReturnableLine {
  key: string;
  line: SaleLine;
  sold: number;
  /** Already taken back by earlier returns of this bill. */
  returned: number;
  /** Whole units that can still come back. */
  max: number;
}

/** The key that ties a sale line to the lines of its returns: the line ref, else the batch. */
function lineKey(line: {
  lineRef?: string | null;
  inventoryId?: string | null;
  sellableRef?: string | null;
}): string {
  if (line.lineRef) return `line:${line.lineRef}`;
  const id =
    line.inventoryId ??
    (line.sellableRef?.startsWith('inventory:')
      ? line.sellableRef.slice('inventory:'.length)
      : line.sellableRef);
  return `lot:${id ?? ''}`;
}

export function returnableLines(
  sale: Pick<SaleSummary, 'items' | 'purchaseId'>,
  earlier: readonly CustomerReturn[],
): ReturnableLine[] {
  const back = new Map<string, number>();
  for (const refund of earlier) {
    if (refund.purchaseId !== sale.purchaseId) continue;
    for (const item of refund.refundedItems ?? []) {
      const key = lineKey(item);
      back.set(key, (back.get(key) ?? 0) + (Number(item.quantity) || 0));
    }
  }
  return (sale.items ?? []).map((line, index) => {
    const key = lineKey(line);
    const sold = Number(line.quantity) || 0;
    const returned = back.get(key) ?? 0;
    return {
      key: `${key}#${index}`,
      line,
      sold,
      returned,
      max: Math.max(0, Math.floor(sold - returned + 1e-9)),
    };
  });
}

/** Steps a quantity by `delta`, kept between 0 and `max`. */
export function stepQuantity(current: number, delta: number, max: number): number {
  return Math.min(max, Math.max(0, current + delta));
}

/** A walk-in sale (the shop's general customer, no name) cannot be refunded to credit. */
export function canRefundOnCredit(sale: Pick<SaleSummary, 'customerId' | 'customerName'>): boolean {
  return Boolean(sale.customerId && sale.customerName?.trim());
}

export function returnMethods(allowCredit: boolean): ReturnMethod[] {
  return allowCredit ? ['CASH', 'ONLINE', 'CREDIT'] : ['CASH', 'ONLINE'];
}

export function customerReturnRequest(
  sale: Pick<SaleSummary, 'purchaseId'>,
  lines: readonly ReturnableLine[],
  quantities: Readonly<Record<string, number>>,
  method: ReturnMethod,
  reason: string,
): CustomerReturnRequest | null {
  const items = lines.flatMap((r) => {
    const quantity = Math.min(r.max, Math.floor(quantities[r.key] ?? 0));
    if (quantity <= 0) return [];
    const id = lineItemId(r.line);
    const isLot =
      Boolean(r.line.inventoryId) || (r.line.sellableRef ?? '').startsWith('inventory:');
    return [
      {
        ...(isLot ? { inventoryId: id } : { sellableRef: r.line.sellableRef ?? id }),
        ...(r.line.lineRef ? { lineRef: r.line.lineRef } : {}),
        quantity,
      },
    ];
  });
  if (items.length === 0) return null;
  return {
    purchaseId: sale.purchaseId,
    paymentMethod: method,
    ...(reason.trim() ? { reason: reason.trim() } : {}),
    items,
  };
}

/** Units chosen across the lines. */
export function totalChosen(quantities: Readonly<Record<string, number>>): number {
  return Object.values(quantities).reduce((sum, q) => sum + (q > 0 ? q : 0), 0);
}

// --- supplier return: the web's unit math ---

type LotUnits = Pick<LotDetail, 'unitConversions' | 'currentCount' | 'currentBaseCount'>;

/** Pack size → base (`VendorPurchaseReturnService.getDisplayToBaseFactor`). */
export function displayToBaseFactor(lot: LotUnits | undefined): number {
  const f = lot?.unitConversions?.factor;
  if (typeof f === 'number' && f > 0 && Number.isFinite(f)) return f;
  return 1;
}

/** The lesser of `currentBaseCount` and `currentCount × factor`, in base units. */
export function maxReturnableBaseUnits(
  lot: LotUnits | undefined,
  lineCount: number | null | undefined,
): number {
  if (!lot) {
    return typeof lineCount === 'number' && lineCount > 0 ? lineCount : 0;
  }
  const factor = displayToBaseFactor(lot);
  let fromSellCount: number | null = null;
  if (typeof lot.currentCount === 'number' && Number.isFinite(lot.currentCount)) {
    fromSellCount = Math.max(0, Math.round(Number(lot.currentCount) * factor));
  }
  let fromStoredBase: number | null = null;
  if (
    typeof lot.currentBaseCount === 'number' &&
    Number.isFinite(lot.currentBaseCount) &&
    lot.currentBaseCount >= 0
  ) {
    fromStoredBase = Math.floor(lot.currentBaseCount);
  }
  if (fromSellCount != null && fromStoredBase != null)
    return Math.min(fromSellCount, fromStoredBase);
  if (fromSellCount != null) return fromSellCount;
  if (fromStoredBase != null) return fromStoredBase;
  if (typeof lineCount === 'number' && lineCount > 0) return lineCount;
  return 0;
}

/** The same cap in the selling unit the stepper counts. */
export function maxReturnableSellUnits(
  lot: LotUnits | undefined,
  lineCount: number | null | undefined,
): number {
  const maxBase = maxReturnableBaseUnits(lot, lineCount);
  if (maxBase <= 0) return 0;
  const factor = Math.max(1, displayToBaseFactor(lot));
  const maxByBase = Math.floor(maxBase / factor);
  if (lot && typeof lot.currentCount === 'number' && Number.isFinite(lot.currentCount)) {
    const sellCap = Math.max(0, Math.floor(Number(lot.currentCount)));
    return Math.min(sellCap, maxByBase);
  }
  return maxByBase;
}

export function sellUnitsToBaseQuantity(lot: LotUnits | undefined, sellQty: number): number {
  const factor = displayToBaseFactor(lot);
  const f = typeof factor === 'number' && factor > 0 && Number.isFinite(factor) ? factor : 1;
  return Math.round(sellQty * f);
}

export interface VendorReturnRow {
  key: string;
  line: VendorBillLine;
  lot: LotDetail | undefined;
  max: number;
}

/**
 * The bill's lines that can go back: they name a batch (old bills may not), one row per batch (the
 * server refuses a batch twice), the batch matched on the id it was asked by (`inventoryId`).
 */
export function vendorReturnRows(
  bill: Pick<VendorBill, 'lines'>,
  lots: readonly LotDetail[],
): VendorReturnRow[] {
  const byId = new Map(lots.map((l) => [l.inventoryId, l]));
  const seen = new Set<string>();
  const rows: VendorReturnRow[] = [];
  for (const line of bill.lines ?? []) {
    const id = line.inventoryId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const lot = byId.get(id);
    rows.push({ key: id, line, lot, max: lot ? maxReturnableSellUnits(lot, line.count) : 0 });
  }
  return rows;
}

export function vendorReturnRequest(
  bill: Pick<VendorBill, 'id'>,
  rows: readonly VendorReturnRow[],
  quantities: Readonly<Record<string, number>>,
  method: ReturnMethod,
  reason: string,
): VendorReturnRequest | null {
  const items = rows.flatMap((r) => {
    const qty = Math.min(r.max, Math.floor(quantities[r.key] ?? 0));
    if (qty <= 0) return [];
    return [{ inventoryId: r.key, baseQuantityReturned: sellUnitsToBaseQuantity(r.lot, qty) }];
  });
  if (items.length === 0) return null;
  return {
    vendorPurchaseInvoiceId: bill.id,
    paymentMethod: method,
    ...(reason.trim() ? { reason: reason.trim() } : {}),
    items,
  };
}

/** The distinct batch ids a vendor bill names, for `POST /inventory/by-ids`. */
export function billLotIds(bill: Pick<VendorBill, 'lines'>): string[] {
  return [...new Set((bill.lines ?? []).flatMap((l) => (l.inventoryId ? [l.inventoryId] : [])))];
}
