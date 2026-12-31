/**
 * Rupee amounts as the web shows them: Indian digit grouping, two decimals (`₹ 1,23,456.50`).
 * React Native's Hermes has `Intl.NumberFormat` with `en-IN`, so no library is needed.
 *
 * The space after `₹` is a no-break space, so the sign never ends a line with its number on the
 * next one. Every money text in the app is built here.
 */
import { NBSP } from './text';

const FORMAT = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `₹ 1,234.50` (no-break space); a missing or non-finite amount reads as `₹ 0.00`. */
export function rupees(amount: number | null | undefined): string {
  const value = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `₹${NBSP}${FORMAT.format(value)}`;
}

/** A count without decimals (`1,240`). */
export function count(value: number | null | undefined): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
}

/**
 * `₹ 1,234` without paise when the amount is whole, `₹ 1,234.50` otherwise: for chips and short
 * summaries where ".00" is noise. Totals and bills keep `rupees()`.
 */
export function rupeesShort(amount: number | null | undefined): string {
  const value = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return Number.isInteger(value) ? `₹${NBSP}${count(value)}` : rupees(value);
}

/** Text typed into an amount field as a number, or null when it is not a positive amount. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value > 0 ? value : null;
}
