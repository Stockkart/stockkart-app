/**
 * Times of day typed on the phone (a shift's start, a check-in): the server's format is 24-hour
 * `HH:mm`. Pure, shared by every Staff part.
 */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** `true` for a full 24-hour `HH:mm`. */
export function isTime(value: string | null | undefined): value is string {
  return typeof value === 'string' && TIME.test(value);
}

/**
 * What the box shows while typing: digits only, the colon put in after the hour ("0930" →
 * "09:30", "930" → "9:30"). A typed ":" or "." is kept as the colon.
 */
export function typedTime(raw: string): string {
  const cleaned = raw.replace(/[.]/g, ':').replace(/[^\d:]/g, '');
  const colon = cleaned.indexOf(':');
  if (colon >= 0) {
    const hours = cleaned.slice(0, colon).slice(0, 2);
    const minutes = cleaned
      .slice(colon + 1)
      .replace(/:/g, '')
      .slice(0, 2);
    return `${hours}:${minutes}`;
  }
  const digits = cleaned.slice(0, 4);
  if (digits.length <= 2) return digits;
  // Three digits: "930" is 9:30, "123" is 12:3 only when the hour can be two digits and the
  // minute's first digit would not fit a one-digit hour ("193" → "19:3").
  if (digits.length === 3) {
    const twoDigitHour = Number(digits.slice(0, 2)) <= 23 && Number(digits[1] + digits[2]) > 59;
    return twoDigitHour ? `${digits.slice(0, 2)}:${digits[2]}` : `${digits[0]}:${digits.slice(1)}`;
  }
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/** "9:05" → "09:05"; "930" → "09:30"; "" → "" (not given); anything else → null (not a time). */
export function normaliseTime(raw: string): string | null {
  const s = raw.trim().replace('.', ':');
  if (s === '') return '';
  const typed = /^\d{3,4}$/.test(s) ? typedTime(s) : s;
  const m = /^(\d{1,2}):(\d{2})$/.exec(typed);
  if (!m) return null;
  const hhmm = `${m[1].padStart(2, '0')}:${m[2]}`;
  return TIME.test(hhmm) ? hhmm : null;
}

/** Minutes after midnight of an `HH:mm` (or `HH:mm:ss`) text; null when it is not a time. */
export function minutesOf(time: string | null | undefined): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(time ?? '');
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
}

/** `HH:mm` of the server's `HH:mm:ss` (or `HH:mm`); empty when there is none. */
export function shortTime(time: string | null | undefined): string {
  const m = /^(\d{2}:\d{2})/.exec(time ?? '');
  return m ? m[1] : '';
}
