/**
 * A dish's bill reference, built exactly as inventory-api parses it (`MenuChoices`, web
 * `core/product/src/model/sellable-ref.ts`):
 *
 * - `menu:<itemId>` for a dish without portions or extras;
 * - `menu:<itemId>@<portionId>` for a portion;
 * - `menu:<itemId>@<portionId>~<groupId>=<optionId>…` with extras, the pairs sorted by group then
 *   option in plain character (code unit) order, never `localeCompare`; with extras and no
 *   portion the portion is empty: `menu:<itemId>@~<groupId>=<optionId>`.
 *
 * Ids only: names and prices never travel; the server prices the line.
 */

export interface MenuChoice {
  groupId: string;
  optionId: string;
}

/** Plain code-unit order, the same as Java's `String.compareTo`. */
function byCodeUnit(a: MenuChoice, b: MenuChoice): number {
  if (a.groupId !== b.groupId) return a.groupId < b.groupId ? -1 : 1;
  if (a.optionId !== b.optionId) return a.optionId < b.optionId ? -1 : 1;
  return 0;
}

export function menuRef(itemId: string, portionId: string | null, choices: MenuChoice[]): string {
  const portion = portionId?.trim() ?? '';
  if (choices.length === 0) return portion ? `menu:${itemId}@${portion}` : `menu:${itemId}`;
  const pairs = [...choices]
    .sort(byCodeUnit)
    .map((c) => `~${c.groupId}=${c.optionId}`)
    .join('');
  return `menu:${itemId}@${portion}${pairs}`;
}

/** The dish id inside a `menu:` reference, or null for any other reference. */
export function menuItemIdOf(ref: string | null | undefined): string | null {
  if (!ref || !ref.startsWith('menu:')) return null;
  const rest = ref.slice('menu:'.length);
  const at = rest.indexOf('@');
  const id = at >= 0 ? rest.slice(0, at) : rest;
  return id || null;
}
