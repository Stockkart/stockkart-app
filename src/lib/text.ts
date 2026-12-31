/**
 * Small helpers for text that must wrap well on a narrow phone. Pure: no Expo or React Native
 * import.
 *
 * A no-break space keeps a short unit together at a line end: `₹` with its number, the three
 * parts of a date, a count with its word. Use `nb()` on short units only; a long name must stay
 * free to wrap.
 */

/** The no-break space (U+00A0). */
export const NBSP = '\u00a0';

/** `text` with every space made no-break, so it wraps as one word ("3 products", "31 Dec 2026"). */
export function nb(text: string): string {
  return text.replace(/ /g, NBSP);
}

/**
 * Parts of a row's second line joined with a middle dot: `GT/26/1303 · 31 Dec 2026 · 3 products`.
 * The dot stays with the part before it, so a line breaks only after a dot, never before one.
 * Empty, `null` and `undefined` parts are skipped. The parts themselves are left as they are:
 * wrap short units in `nb()` (dates and money from the shared helpers already are).
 */
export function dotJoin(...parts: ReadonlyArray<string | null | undefined | false>): string {
  return parts
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter((part) => part.length > 0)
    .join(`${NBSP}· `);
}
