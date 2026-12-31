/**
 * Estimate → GST bill, made easy. On the computer this is: lock (to print), Convert to invoice,
 * then Process payment and Checkout, and an estimate with stock that was taken in without a
 * vendor's GST bill is simply refused ("Estimate-only (BASIC) stock cannot convert to invoice").
 * Here one button runs a check first and shows only what stands in the way, with a fix beside it:
 *
 * - **Estimate-only stock** (`EstimateInventoryPolicy.isEstimateOnly`: the batch's
 *   `sellRestriction` is `ESTIMATE_ONLY`, or it is a `BASIC` batch with none). The server never
 *   lets such a batch onto a GST bill and nothing on a batch can change that. The fix the server
 *   does allow: bill the same product from a batch that came with a GST purchase bill
 *   (`pickBilledStock`), or leave the item off.
 * - **Not enough stock** (the payment would be refused later, on the Pay screen): bill what there
 *   is, or leave the item off. This is rare: an open or locked estimate holds its stock against
 *   other bills, so a shortage needs the stock to have left another way (a shelf count, a return
 *   to the vendor).
 *
 * With nothing in the way the estimate is converted at once (`POST /estimates/{id}/convert`, from
 * Open or Locked: the server needs no lock step) and the bill opens ready to pay. Stock shortages
 * are fixed on the new bill right after converting. With estimate-only stock the server refuses
 * the conversion, so the GST bill is made as a new bill from the estimate's items
 * (`POST /cart/quotations` + `/cart/upsert`) and the estimate stays in the list as it is.
 *
 * Pure apart from the injected client.
 */
import type {
  CartLine,
  CartLineEdit,
  CartResponse,
  InventoryItem,
  LotDetail,
} from '../../api/contracts';
import type { ShopClient } from '../../api/shopClient';
import { lineFree, lineItemId } from '../sell/billController';

export type BillProblem = 'estimateOnly' | 'short';

/** What to do with a line that cannot go on the bill as it is. */
export type BillFix = 'swap' | 'reduce' | 'drop';

export interface BillCheckLine {
  /** Index of the line on the estimate. */
  index: number;
  line: CartLine;
  problem: BillProblem | null;
  /** Whole selling units in stock, for a line that is short. */
  available: number;
  /** Billed stock of the same product, for an estimate-only line; null when the shop has none. */
  billed: InventoryItem | null;
}

export interface BillCheck {
  lines: BillCheckLine[];
  /** Nothing stands in the way: convert at once. */
  clear: boolean;
  /** Any estimate-only line: the server will refuse `convert`, so the bill is made afresh. */
  needsNewBill: boolean;
}

/** Mirrors `EstimateInventoryPolicy.isEstimateOnly`; without the batch, the line's own mode. */
export function isEstimateOnly(
  lot: Pick<LotDetail, 'sellRestriction' | 'billingMode'> | null | undefined,
  line: Pick<CartLine, 'billingMode'>,
): boolean {
  if (!lot) return line.billingMode === 'BASIC';
  if (lot.sellRestriction === 'ESTIMATE_ONLY') return true;
  return lot.billingMode === 'BASIC' && lot.sellRestriction == null;
}

/** Whole selling units of a line's batch still in stock. */
export function unitsInStock(lot: LotDetail, line: CartLine): number {
  const factor = Math.max(1, Number(line.unitFactor) || 1);
  const base = lot.currentBaseCount ?? (Number(lot.currentCount) || 0);
  return Math.max(0, Math.floor((Number(base) || 0) / factor + 1e-9));
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * Billed stock that can stand in for an estimate-only batch: another batch with the same barcode
 * (else the same name) that may go on a GST bill and has enough for the line; of several, the one
 * with the most stock.
 */
export function pickBilledStock(
  line: CartLine,
  lot: Pick<LotDetail, 'barcode' | 'name'> | null,
  found: readonly InventoryItem[],
): InventoryItem | null {
  const self = lineItemId(line);
  const need = Number(line.quantity) || 0;
  const usable = found.filter(
    (item) =>
      item.id !== self &&
      item.billingMode !== 'BASIC' &&
      item.sellRestriction !== 'ESTIMATE_ONLY' &&
      (Number(item.currentCount) || 0) >= need &&
      (lot?.barcode ? same(item.barcode, lot.barcode) : same(item.name, lot?.name ?? line.name)),
  );
  return (
    [...usable].sort((a, b) => (Number(b.currentCount) || 0) - (Number(a.currentCount) || 0))[0] ??
    null
  );
}

export function checkEstimate(
  estimate: Pick<CartResponse, 'items'>,
  lots: readonly LotDetail[],
  billed: ReadonlyMap<number, InventoryItem | null>,
): BillCheck {
  const byId = new Map(lots.map((lot) => [lot.inventoryId, lot]));
  const lines = (estimate.items ?? []).map((line, index): BillCheckLine => {
    const lot = byId.get(lineItemId(line)) ?? null;
    const none = { index, line, available: 0, billed: null };
    if (line.sellMode === 'menu') return { ...none, problem: null };
    if (isEstimateOnly(lot, line)) {
      return { ...none, problem: 'estimateOnly', billed: billed.get(index) ?? null };
    }
    if (lot) {
      const available = unitsInStock(lot, line);
      if (available < (Number(line.quantity) || 0)) return { ...none, problem: 'short', available };
    }
    return { ...none, problem: null };
  });
  return {
    lines,
    clear: lines.every((l) => l.problem === null),
    needsNewBill: lines.some((l) => l.problem === 'estimateOnly'),
  };
}

/** The fixes a problem line can take, the best first (the one chosen at the start). */
export function fixesFor(row: BillCheckLine): BillFix[] {
  if (row.problem === 'estimateOnly') return row.billed ? ['swap', 'drop'] : ['drop'];
  if (row.problem === 'short') return row.available > 0 ? ['reduce', 'drop'] : ['drop'];
  return [];
}

export type BillChoices = Readonly<Record<number, BillFix>>;

/** The choice each problem line starts with. */
export function defaultChoices(check: BillCheck): Record<number, BillFix> {
  const choices: Record<number, BillFix> = {};
  for (const row of check.lines) {
    const first = fixesFor(row)[0];
    if (first) choices[row.index] = first;
  }
  return choices;
}

/** How many of the estimate's lines end up on the bill. */
export function linesOnBill(check: BillCheck, choices: BillChoices): number {
  return check.lines.filter((row) => row.problem === null || choices[row.index] !== 'drop').length;
}

type BillClient = Pick<
  ShopClient,
  | 'sellEstimate'
  | 'lotsByIds'
  | 'search'
  | 'convertSellEstimate'
  | 'createBill'
  | 'changeBill'
  | 'setBillCharges'
  | 'discardBill'
>;

/** Reads the estimate, its batches, and billed stock for each estimate-only line. */
export async function loadBillCheck(
  client: Pick<BillClient, 'sellEstimate' | 'lotsByIds' | 'search'>,
  estimateId: string,
): Promise<{ estimate: CartResponse; check: BillCheck }> {
  const estimate = await client.sellEstimate(estimateId);
  const stockLines = (estimate.items ?? []).filter((l) => l.sellMode !== 'menu');
  const ids = [...new Set(stockLines.map(lineItemId).filter(Boolean))];
  const lots = ids.length > 0 ? await client.lotsByIds(ids) : [];
  const byId = new Map(lots.map((lot) => [lot.inventoryId, lot]));
  const billed = new Map<number, InventoryItem | null>();
  for (const [index, line] of (estimate.items ?? []).entries()) {
    const lot = byId.get(lineItemId(line)) ?? null;
    if (line.sellMode === 'menu' || !isEstimateOnly(lot, line)) continue;
    const text = lot?.barcode?.trim() || lot?.name?.trim() || line.name;
    const found = await client.search(text, 'scan-sell').catch(() => null);
    billed.set(index, pickBilledStock(line, lot, found?.data ?? []));
  }
  return { estimate, check: checkEstimate(estimate, lots, billed) };
}

/** A line's own price, discount and free items, to put on the same batch on a new bill. */
function carriedTerms(line: CartLine): CartLineEdit {
  const free = lineFree(line);
  return {
    id: lineItemId(line),
    ...(line.saleUnit ? { unit: line.saleUnit } : {}),
    priceToRetail: Number(line.priceToRetail) || 0,
    ...(Number(line.saleAdditionalDiscount) > 0
      ? { saleAdditionalDiscount: Number(line.saleAdditionalDiscount) }
      : {}),
    ...(free
      ? { schemeType: 'FIXED_UNITS' as const, schemePayFor: free.payFor, schemeFree: free.free }
      : {}),
  };
}

/**
 * Makes the GST bill and answers its id (an open bill, ready to pay).
 *
 * - No estimate-only line: the server converts the estimate (it becomes "Turned into a bill"),
 *   then the lines chosen as "bill what there is" or "leave off" are cut down on the new bill.
 * - Otherwise: a new bill with the estimate's customer and charges; kept lines go on with their
 *   price, discount and free items; a swapped line goes on from the billed batch at that batch's
 *   own price (its GST differs from the estimate-only batch). A bill that cannot be filled is
 *   discarded again, so no half-made bill is left behind.
 */
export async function makeBill(
  client: BillClient,
  estimate: CartResponse,
  check: BillCheck,
  choices: BillChoices,
  businessType: string,
): Promise<string> {
  const qty = (line: CartLine) => Number(line.quantity) || 0;
  if (!check.needsNewBill) {
    const converted = await client.convertSellEstimate(estimate.purchaseId);
    const cuts = check.lines.flatMap((row) => {
      if (row.problem !== 'short') return [];
      const keep = choices[row.index] === 'reduce' ? row.available : 0;
      const less = qty(row.line) - keep;
      return less > 0 ? [{ id: lineItemId(row.line), quantity: -less }] : [];
    });
    if (cuts.length > 0) {
      await client.changeBill({
        businessType,
        purchaseId: converted.salePurchaseId,
        items: cuts,
      });
    }
    return converted.salePurchaseId;
  }

  const adds: Array<{ id: string; quantity: number }> = [];
  const terms: CartLineEdit[] = [];
  for (const row of check.lines) {
    const fix = choices[row.index];
    if (row.problem === null) {
      adds.push({ id: lineItemId(row.line), quantity: qty(row.line) });
      terms.push(carriedTerms(row.line));
    } else if (row.problem === 'estimateOnly' && fix === 'swap' && row.billed) {
      adds.push({ id: row.billed.id, quantity: qty(row.line) });
    } else if (row.problem === 'short' && fix === 'reduce' && row.available > 0) {
      adds.push({ id: lineItemId(row.line), quantity: row.available });
      terms.push(carriedTerms(row.line));
    }
  }
  const bill = await client.createBill({ businessType });
  try {
    await client.changeBill({
      businessType,
      purchaseId: bill.purchaseId,
      items: adds,
      ...(estimate.customerId ? { customerId: estimate.customerId } : {}),
      ...(estimate.customerName ? { customerName: estimate.customerName } : {}),
      ...(estimate.customerPhone ? { customerPhone: estimate.customerPhone } : {}),
    });
    if (terms.length > 0) {
      await client.changeBill({ businessType, purchaseId: bill.purchaseId, items: terms });
    }
    const delivery = Number(estimate.deliveryCharge) || 0;
    const other = Number(estimate.otherCharges) || 0;
    if (delivery > 0 || other > 0) {
      await client.setBillCharges({
        purchaseId: bill.purchaseId,
        ...(delivery > 0 ? { deliveryCharge: delivery } : {}),
        ...(other > 0 ? { otherCharges: other } : {}),
      });
    }
  } catch (error) {
    await client.discardBill(bill.purchaseId).catch(() => undefined);
    throw error;
  }
  return bill.purchaseId;
}
