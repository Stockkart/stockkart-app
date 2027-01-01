/**
 * Bonuses, deductions and this month's advance cut on a draft salary line. The server replaces
 * ALL of a line's manual items on each save and works the line out again
 * (`PayrollService.saveAdjustments`), so every change here builds the whole list and the screen
 * shows the line the server answers with. The limits mirror `PayrollAdjustmentValidator`: at most
 * 20 items, a note of at most 100 characters, an amount above 0 with at most 2 decimals and at
 * most ₹1 crore; the advance cut may be 0 ("take nothing this month"). Nothing here adds money up.
 * Pure.
 */
import type {
  ManualItem,
  ManualItemKind,
  PayLineDetail,
  SavePayAdjustmentsRequest,
} from '../../../api/staffPayCalls';
import { t, type StringId } from '../../../i18n';

export const MAX_ITEMS = 20;
export const MAX_ITEM_NOTE = 100;
const MAX_AMOUNT = 10_000_000;

/** A typed rupee amount, or null when it is not one (`1500`, `1500.5`, `1,500.50`). */
export function moneyOf(text: string): number | null {
  const cleaned = text.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** What is wrong with a typed amount, as a string id; null when the server would take it. */
export function amountProblem(
  text: string,
  options: { allowZero?: boolean } = {},
): StringId | null {
  if (!text.trim()) return 'staffAdjust.amountNeeded';
  const value = moneyOf(text);
  if (value == null) return 'staffAdjust.amountBad';
  if (value > MAX_AMOUNT) return 'staffAdjust.amountTooBig';
  if (value === 0 && !options.allowZero) return 'staffAdjust.amountZero';
  return null;
}

/** The line's manual items as the server holds them. */
export function itemsOf(line: PayLineDetail): ManualItem[] {
  return (line.manualItems ?? []).map((m) => ({
    kind: m.kind,
    note: m.note ?? null,
    amount: m.amount,
  }));
}

export function canAddItem(line: PayLineDetail): boolean {
  return itemsOf(line).length < MAX_ITEMS;
}

/** "Bonus" / "Deduction". */
export function kindLabel(kind: ManualItemKind): string {
  return kind === 'BONUS' ? t('staffAdjust.bonus') : t('staffAdjust.deduction');
}

/** The row title of an item: its note, or its kind when it has none. */
export function itemLabel(item: ManualItem): string {
  return item.note?.trim() || kindLabel(item.kind);
}

/**
 * The advance cut can be changed only when there is something to take back (or a hand-set amount
 * to undo): the web's rule (`PayrollLineDrawer.tsx`, `hasAdvance`).
 */
export function hasAdvance(line: PayLineDetail): boolean {
  return (
    (line.advanceRecoveries ?? []).length > 0 ||
    line.advanceOutstandingAfter != null ||
    line.advanceOverride != null
  );
}

function itemOf(kind: ManualItemKind, amount: number, note: string): ManualItem {
  return { kind, amount, note: note.trim() ? note.trim() : null };
}

/**
 * The whole body for one change. The parts not being changed are sent back as the server holds
 * them, so adding a bonus never drops a hand-set advance cut and the other way round.
 */
export function adjustmentsBody(
  line: PayLineDetail,
  change:
    | { kind: 'add'; item: { kind: ManualItemKind; amount: number; note: string } }
    | {
        kind: 'change';
        index: number;
        item: { kind: ManualItemKind; amount: number; note: string };
      }
    | { kind: 'remove'; index: number }
    /** `null` = back to the server's automatic amount. */
    | { kind: 'advance'; amount: number | null },
): SavePayAdjustmentsRequest {
  const items = itemsOf(line);
  const advanceOverride = line.advanceOverride ?? null;
  switch (change.kind) {
    case 'add':
      return {
        manualItems: [...items, itemOf(change.item.kind, change.item.amount, change.item.note)],
        advanceOverride,
      };
    case 'change':
      return {
        manualItems: items.map((m, i) =>
          i === change.index ? itemOf(change.item.kind, change.item.amount, change.item.note) : m,
        ),
        advanceOverride,
      };
    case 'remove':
      return { manualItems: items.filter((_, i) => i !== change.index), advanceOverride };
    case 'advance':
      return { manualItems: items, advanceOverride: change.amount };
  }
}
