/**
 * Turning an entry estimate into a vendor bill in one go: what is still missing before the bill
 * can be saved, split into what can be fixed right on the check screen (the vendor, a product's
 * HSN code and GST rate, the part-paid amount, the GST-treatment confirm) and what needs the
 * product screen (a missing price, a required shop field). Pure.
 *
 * Facts it follows (`StockEntryEstimateService`, inventory-api `main` 2fdc0593):
 * - `POST /stock-entry-estimates/{id}/mark-converted` takes an OPEN estimate as well as a locked
 *   one that waits for its bill, so no lock is needed first.
 * - Locking an estimate without GST adds stock that sells on estimates only and can never become
 *   a bill; locking one with GST only freezes it. Neither is part of making a bill.
 * - The bill itself is `POST /inventory/bulk` with the vendor; the totals are the preview's.
 */
import type { StockItemProblem } from '@stockkart/shop-rules';

import type { LastInventory, PurchasePreview } from '../../api/contracts';
import {
  draftProblems,
  lineProblems,
  totalRate,
  type DraftContext,
  type DraftLine,
  type DraftProblem,
  type StockDraft,
} from './stockDraft';
import { sanitizeHsn } from '@stockkart/shop-rules';

/** The line problems the check screen fixes in place. */
const HSN_CODES = new Set(['item.hsnRequired', 'item.hsnShape']);
const GST_CODES = new Set(['item.gstRequired', 'item.gstRange']);

export interface CheckLine {
  key: string;
  name: string;
  /** The HSN code is missing or not 4 to 8 digits. */
  hsn: StockItemProblem | null;
  /** The GST rate is missing or out of range. */
  gst: StockItemProblem | null;
  /** Everything else: fixed on the product screen. */
  others: StockItemProblem[];
}

export interface BillCheck {
  vendorMissing: boolean;
  noLines: boolean;
  /** Lines with something missing, in bill order. */
  lines: CheckLine[];
  /** Problems of the bill itself that are not the vendor or the lines (date, part-paid, …). */
  rest: DraftProblem[];
  /** How many things are left to fix (a line counts once). */
  missing: number;
  ready: boolean;
}

export function checkLine(line: DraftLine, ctx: DraftContext): CheckLine {
  const problems = lineProblems(line, ctx, false);
  return {
    key: line.key,
    name: line.name.trim(),
    hsn: problems.find((p) => HSN_CODES.has(p.code)) ?? null,
    gst: problems.find((p) => GST_CODES.has(p.code)) ?? null,
    others: problems.filter((p) => !HSN_CODES.has(p.code) && !GST_CODES.has(p.code)),
  };
}

/** What is missing before the estimate can be saved as a bill. */
export function billCheck(
  draft: StockDraft,
  ctx: DraftContext,
  preview: PurchasePreview | null,
): BillCheck {
  const all = draftProblems({ ...draft, mode: 'bill', withGst: true }, ctx, preview);
  const lines = draft.lines
    .map((l) => checkLine(l, ctx))
    .filter((l) => l.hsn !== null || l.gst !== null || l.others.length > 0);
  const rest = all.filter(
    (p) =>
      p.code !== 'draft.vendorRequired' &&
      p.code !== 'draft.noLines' &&
      p.code !== 'draft.lineProblems' &&
      p.code !== 'draft.previewMissing',
  );
  const vendorMissing = all.some((p) => p.code === 'draft.vendorRequired');
  const noLines = all.some((p) => p.code === 'draft.noLines');
  const missing = (vendorMissing ? 1 : 0) + (noLines ? 1 : 0) + lines.length + rest.length;
  return {
    vendorMissing,
    noLines,
    lines,
    rest,
    missing,
    ready: missing === 0 && preview !== null,
  };
}

/** The keys of the lines whose HSN or GST the check screen asks for. */
export function linesToAsk(check: BillCheck): string[] {
  return check.lines.filter((l) => l.hsn !== null || l.gst !== null).map((l) => l.key);
}

/**
 * Fills a catalog product's empty HSN code and GST rate from its last purchase (the same fill the
 * product screen does on a pick). Prices and quantities are never touched. Returns the draft and
 * the keys of the lines it filled.
 */
export function fillFromLastPurchase(
  draft: StockDraft,
  last: Readonly<Record<string, LastInventory | null | undefined>>,
): { draft: StockDraft; filled: string[] } {
  const filled: string[] = [];
  const lines = draft.lines.map((line) => {
    const known = line.productId ? last[line.productId] : null;
    if (!known) return line;
    const hsn = line.hsn.trim() === '' ? sanitizeHsn(known.hsn ?? '') : line.hsn;
    const gstRate = line.gstRate.trim() === '' ? totalRate(known.cgst, known.sgst) : line.gstRate;
    if (hsn === line.hsn && gstRate === line.gstRate) return line;
    filled.push(line.key);
    return { ...line, hsn, gstRate };
  });
  return filled.length > 0 ? { draft: { ...draft, lines }, filled } : { draft, filled };
}

/** The product ids whose last purchase is worth asking for: a catalog line without HSN or GST. */
export function productsToLookUp(draft: StockDraft): string[] {
  const ids = draft.lines
    .filter((l) => l.productId && (l.hsn.trim() === '' || l.gstRate.trim() === ''))
    .map((l) => l.productId as string);
  return [...new Set(ids)];
}

/** One GST rate on every line that has none (the "Same for all" chips). */
export function setGstWhereEmpty(
  draft: StockDraft,
  rate: string,
  keys: readonly string[],
): StockDraft {
  const wanted = new Set(keys);
  return {
    ...draft,
    lines: draft.lines.map((l) => (wanted.has(l.key) ? { ...l, gstRate: rate } : l)),
  };
}

/** The draft an estimate editor hands to the check screen: a bill that remembers its estimate. */
export function asBillDraft(
  draft: StockDraft,
  estimate: { id: string; estimateNo: string | null },
): StockDraft {
  return {
    ...draft,
    mode: 'bill',
    withGst: true,
    estimateId: estimate.id,
    estimateNo: estimate.estimateNo,
    estimateOpen: true,
    confirmConflict: false,
  };
}

/**
 * Taps from "I have an estimate" to "the bill is saved", for the write-up: the old phone flow
 * (edit, switch GST on, open every product for its GST, pick the vendor, lock, find it under
 * Locked, turn into a bill, choose how it was paid, save) against the check screen.
 */
export function tapCount(products: number): { before: number; after: number } {
  return {
    // Edit, GST row, With GST, 3 per product (open, rate, done), vendor (open, pick), More, Lock,
    // Locked chip, Turn into a bill, Paid (open, choose, done), Save.
    before: 3 + products * 3 + 2 + 2 + 2 + 3 + 1,
    // Turn into a bill, vendor (open, pick), one GST tap per product, Save bill.
    after: 1 + 2 + products + 1,
  };
}
