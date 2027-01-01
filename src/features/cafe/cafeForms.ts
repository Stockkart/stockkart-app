/**
 * The rules of the small cafe forms, kept pure so they are tested without a screen:
 *
 * - **Count** (web `CafeCountPage.tsx`): only typed lines are sent; a line's system stock is frozen
 *   the moment it is first typed in and sent as `systemAtEntry` (the server applies
 *   `counted − systemAtEntry` to today's stock, so a later reload must not move it).
 * - **Throw away** (web `CafeThrowAwayPage.tsx`): a whole amount above 0 and a reason.
 * - **Phone-order payment**: one leg (cash, UPI, card or bank), never more cash than is due (the
 *   server refuses it); what the guest handed over in cash goes as `cashReceived`.
 * - The request id rule both stock forms share: keep it while the server may have saved the entry
 *   (not reached), make a new one after an answer.
 */
import type {
  CafePaymentMode,
  CafePaymentRequest,
  CafeStockSheetLine,
  CafeWasteReason,
  SaveCafeStockCountRequest,
} from '../../api/cafeContracts';
import { isNotReachable } from '../../api/transport';
import { t } from '../../i18n';
import { attemptId } from '../../lib/ids';
import { count as countText } from '../../lib/money';

/**
 * `GMS` → `g`, `MLT` → `ml`, `PCS` → `pcs`, `UNT` / `NOS` → `units`; anything else as written,
 * lower case.
 */
export function unitLabel(baseUnit: string | null | undefined): string {
  const unit = (baseUnit ?? '').trim().toUpperCase();
  if (['GMS', 'G', 'GM', 'GRAM', 'GRAMS'].includes(unit)) return 'g';
  if (['MLT', 'ML'].includes(unit)) return 'ml';
  if (['PCS', 'PC', 'PIECE', 'PIECES'].includes(unit)) return 'pcs';
  if (['UNT', 'UNIT', 'UNITS', 'NOS', 'NO', 'NUMBERS'].includes(unit)) return t('cafe.unitUnits');
  return unit.toLowerCase();
}

/**
 * The unit in plain words, for a sentence ("Counted in grams"): the GST unit codes a shopkeeper
 * should never have to read (`UNT`, `NOS`, `GMS`, `MLT` …) become everyday names. A unit the app
 * does not know reads as written, lower case.
 */
export function unitName(baseUnit: string | null | undefined): string {
  const unit = (baseUnit ?? '').trim().toUpperCase();
  if (['GMS', 'G', 'GM', 'GRAM', 'GRAMS'].includes(unit)) return t('cafe.unitGrams');
  if (['KGS', 'KG', 'KILOGRAM', 'KILOGRAMS'].includes(unit)) return t('cafe.unitKg');
  if (['MLT', 'ML'].includes(unit)) return t('cafe.unitMl');
  if (['LTR', 'L', 'LITRE', 'LITRES'].includes(unit)) return t('cafe.unitLitres');
  if (['PCS', 'PC', 'PIECE', 'PIECES'].includes(unit)) return t('cafe.unitPieces');
  if (['UNT', 'UNIT', 'UNITS', 'NOS', 'NO', 'NUMBERS', ''].includes(unit))
    return t('cafe.unitUnits');
  return unit.toLowerCase();
}

/** A whole number of 0 or more ("12"), as the count and waste forms take. */
export function wholeNumber(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) ? n : null;
}

/** "Loss 300 g", "Found extra 50 g", "No gap": the server's `loss` (below 0 = found extra). */
export function gapText(loss: number, unit: string): string {
  if (loss > 0) return t('cafe.loss', { amount: countText(loss), unit });
  if (loss < 0) return t('cafe.foundExtra', { amount: countText(-loss), unit });
  return t('cafe.noGap');
}

/** After a save attempt: the same id while the entry may have been saved, else a new one. */
export function requestIdAfter(error: unknown, current: string, next = attemptId): string {
  return isNotReachable(error) ? current : next();
}

// --- count ---

export interface CountEntry {
  counted: string;
  systemAtEntry: number;
}

export type CountEntries = Record<string, CountEntry>;

/** Typing in a line: the first keystroke freezes its system stock; clearing it drops the line. */
export function enterCount(
  entries: CountEntries,
  line: CafeStockSheetLine,
  text: string,
): CountEntries {
  const { [line.productId]: old, ...rest } = entries;
  if (text.trim() === '') return rest;
  return {
    ...rest,
    [line.productId]: { counted: text, systemAtEntry: old?.systemAtEntry ?? line.systemStock },
  };
}

/** The stock a line shows: the frozen number once typed in, else the sheet's. */
export function shownStock(entries: CountEntries, line: CafeStockSheetLine): number {
  return entries[line.productId]?.systemAtEntry ?? line.systemStock;
}

/** The request, in sheet order; null while nothing is typed or a typed amount is not whole. */
export function countRequest(
  requestId: string,
  lines: readonly CafeStockSheetLine[],
  entries: CountEntries,
): SaveCafeStockCountRequest | null {
  const sent: SaveCafeStockCountRequest['lines'] = [];
  for (const line of lines) {
    const entry = entries[line.productId];
    if (!entry) continue;
    const counted = wholeNumber(entry.counted);
    if (counted == null) return null;
    sent.push({ productId: line.productId, systemAtEntry: entry.systemAtEntry, counted });
  }
  return sent.length > 0 ? { requestId, lines: sent } : null;
}

// --- throw away ---

export const WASTE_REASONS: readonly CafeWasteReason[] = ['ROTTEN', 'SPILLED', 'EXPIRED', 'OTHER'];

/** Server limit on the note (`CafeWasteService`). */
export const WASTE_NOTE_MAX = 200;

export function wasteAmount(text: string): number | null {
  const n = wholeNumber(text);
  return n != null && n > 0 ? n : null;
}

// --- phone-order payment ---

export interface PaymentDraft {
  mode: CafePaymentMode;
  amount: string;
  /** Cash only: what the guest handed over. */
  handed: string;
}

export type PaymentProblem = 'amount' | 'cashOverDue' | 'handedShort';

function money(text: string): number | null {
  const cleaned = text.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 ? n : null;
}

/** The request for one payment leg, or the problem to show. `due` is the order's `balance`. */
export function paymentRequest(
  draft: PaymentDraft,
  due: number,
): { request: CafePaymentRequest } | { problem: PaymentProblem } {
  const amount = money(draft.amount);
  if (amount == null) return { problem: 'amount' };
  if (draft.mode === 'CASH' && amount > due + 0.0001) return { problem: 'cashOverDue' };
  const request: CafePaymentRequest = { legs: [{ mode: draft.mode, amount }] };
  if (draft.mode === 'CASH' && draft.handed.trim() !== '') {
    const handed = money(draft.handed);
    if (handed == null || handed < amount) return { problem: 'handedShort' };
    if (handed > amount) request.cashReceived = handed;
  }
  return { request };
}

/** A typed hand-back amount, or null. */
export function refundAmount(text: string): number | null {
  return money(text);
}
