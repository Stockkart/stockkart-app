/**
 * When a scan or a typed barcode goes straight into the bill: the same rule as the web's Scan &
 * Sell (`core/product/src/lib/scanDirectAdd.ts`). The text must look like a barcode (8 digits or
 * more), the search must have found exactly one batch, and that batch must carry exactly that
 * barcode (a pattern search can match digits inside a name). Otherwise the user picks from a list.
 */
import type { InventoryItem } from '../../api/contracts';

/** EAN-8 and longer: a scanner read this, not a person searching by name. */
const BARCODE_PATTERN = /^\d{8,}$/;

export function looksLikeBarcode(text: string): boolean {
  return BARCODE_PATTERN.test(text.trim());
}

export function pickDirectAddMatch(
  text: string,
  results: readonly InventoryItem[],
  totalItems: number = results.length,
): InventoryItem | null {
  const code = text.trim();
  if (!looksLikeBarcode(code)) return null;
  if (results.length !== 1 || totalItems !== 1) return null;
  const only = results[0];
  return only.barcode?.trim() === code ? only : null;
}

/** Typing pauses this long before a search runs (Sell, Products, Customer). */
export const SEARCH_DEBOUNCE_MS = 300;
