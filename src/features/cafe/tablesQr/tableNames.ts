/**
 * Table names, ported from the web's `plugins/cafe/src/lib/tableNames.ts` (same rules, same
 * results) plus the one-table clean-up the server does itself (`CafeTableService.cleanName`).
 */

/** Longest a table name may be, as the API allows. */
export const TABLE_NAME_MAX = 40;

/** The most tables one "Add tables" press makes. */
export const MAX_TABLES_AT_ONCE = 50;

/** Longest "Name starts with", as the web's field. */
export const TABLE_PREFIX_MAX = 20;

/** Spaces at the ends dropped and runs of spaces made one, as the server stores a name. */
export function cleanTableName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/**
 * The next free number for names like "T1", "T2": one above the highest such name with this
 * prefix (case ignored), else 1.
 */
export function nextTableNumber(names: readonly string[], prefix: string): number {
  const p = prefix.trim().toLocaleLowerCase();
  let high = 0;
  for (const name of names) {
    const n = name.trim().toLocaleLowerCase();
    if (!n.startsWith(p)) continue;
    const rest = n.slice(p.length).trim();
    if (/^\d+$/.test(rest)) high = Math.max(high, Number(rest));
  }
  return high + 1;
}

/**
 * "T" from 13 to 15 → ["T13", "T14", "T15"]; a prefix ending in a letter joins the number
 * directly, one ending in a word gets a space ("Table 13"). Empty when the range is not usable.
 */
export function tableRange(prefix: string, from: number, to: number): string[] {
  const p = prefix.trim();
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return [];
  if (to - from + 1 > MAX_TABLES_AT_ONCE) return [];
  const joiner = p.length > 1 && /[a-z]$/i.test(p) ? ' ' : '';
  const out: string[] = [];
  for (let n = from; n <= to; n += 1) out.push(`${p}${joiner}${n}`.slice(0, TABLE_NAME_MAX));
  return out;
}

/** Names in the range that a table already has (case ignored). */
export function takenNames(range: readonly string[], existing: readonly string[]): string[] {
  const have = new Set(existing.map((n) => n.trim().toLocaleLowerCase()));
  return range.filter((n) => have.has(n.toLocaleLowerCase()));
}

/** "T13, T14 … T20" for more than three names, else all of them. */
export function namesPreview(names: readonly string[]): string {
  return names.length > 3
    ? `${names[0]}, ${names[1]} … ${names[names.length - 1]}`
    : names.join(', ');
}

/** A typed number box: digits only, else NaN (so the range is not usable). */
export function boxNumber(text: string): number {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
}

/** Whether the range asks for more than one press may make. */
export function tooManyTables(from: number, to: number): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && to - from + 1 > MAX_TABLES_AT_ONCE;
}
