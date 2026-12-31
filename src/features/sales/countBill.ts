/**
 * "Count this bill" (the web's stock-correction source "by invoice"): the bill's batches go onto
 * the count list, and the correction names the bill (`CreateInventoryCorrectionRequest` takes
 * `vendorPurchaseInvoiceId`, `invoiceNo`, `vendorId`, `vendorName`; the web never fills them).
 */
import type { InventoryItem, LotDetail, VendorBill } from '../../api/contracts';

export interface CountBill {
  vendorPurchaseInvoiceId: string;
  invoiceNo?: string;
  vendorId?: string;
  vendorName?: string;
  items: InventoryItem[];
}

/** A batch from `lotsByIds` as the count list's row (`id` is the batch id). */
export function lotAsItem(lot: LotDetail): InventoryItem {
  return {
    id: lot.inventoryId,
    lotId: lot.lotId,
    barcode: lot.barcode ?? null,
    name: lot.name,
    companyName: lot.companyName ?? null,
    maximumRetailPrice: lot.maximumRetailPrice,
    ...(lot.costPrice !== undefined ? { costPrice: lot.costPrice } : {}),
    priceToRetail: lot.priceToRetail,
    currentCount: lot.currentCount,
    batchNo: lot.batchNo ?? null,
  };
}

/** The bill's batches in bill order (each once), matched on the batch id. */
export function countBillOf(bill: VendorBill, lots: readonly LotDetail[]): CountBill {
  const byId = new Map(lots.map((l) => [l.inventoryId, l]));
  const seen = new Set<string>();
  const items: InventoryItem[] = [];
  for (const line of bill.lines ?? []) {
    const lot = line.inventoryId ? byId.get(line.inventoryId) : undefined;
    if (!lot || seen.has(lot.inventoryId)) continue;
    seen.add(lot.inventoryId);
    items.push(lotAsItem(lot));
  }
  return {
    vendorPurchaseInvoiceId: bill.id,
    ...(bill.invoiceNo ? { invoiceNo: bill.invoiceNo } : {}),
    ...(bill.vendorId ? { vendorId: bill.vendorId } : {}),
    ...(bill.vendorName ? { vendorName: bill.vendorName } : {}),
    items,
  };
}

/** The correction's bill fields (everything but the rows). */
export function correctionBillFields(
  bill: CountBill,
): Pick<CountBill, 'vendorPurchaseInvoiceId' | 'invoiceNo' | 'vendorId' | 'vendorName'> {
  return {
    vendorPurchaseInvoiceId: bill.vendorPurchaseInvoiceId,
    ...(bill.invoiceNo ? { invoiceNo: bill.invoiceNo } : {}),
    ...(bill.vendorId ? { vendorId: bill.vendorId } : {}),
    ...(bill.vendorName ? { vendorName: bill.vendorName } : {}),
  };
}
