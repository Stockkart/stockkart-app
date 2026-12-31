/**
 * The one place that turns a day, a time or a server instant into the text a user reads.
 * Pure: no Expo or React Native import.
 *
 * - Dates read `31 Dec 2026`; the short form `31 Dec` is for rows where the year is obvious.
 * - Times are 12-hour with a small am / pm, the way people in India say them: `4:09 pm`.
 * - A date and a time together read `31 Dec, 4:09 pm` (`31 Dec 2026, 4:09 pm` with the year).
 *
 * Every text built here uses no-break spaces, so a date or a time never splits across two lines.
 * Server instants are shown in India time whatever the phone's time zone is.
 */
import { t, type StringId } from '../i18n';
import { NBSP } from './text';

const MONTHS: readonly StringId[] = [
  'month.jan',
  'month.feb',
  'month.mar',
  'month.apr',
  'month.may',
  'month.jun',
  'month.jul',
  'month.aug',
  'month.sep',
  'month.oct',
  'month.nov',
  'month.dec',
];

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** The India-time calendar fields of an instant, or null when it is missing or not a date. */
function istParts(
  instant: string | number | Date | null | undefined,
): { day: string; hour: number; minute: number } | null {
  if (instant === null || instant === undefined || instant === '') return null;
  const ms =
    instant instanceof Date
      ? instant.getTime()
      : typeof instant === 'number'
      ? instant
      : Date.parse(instant);
  if (!Number.isFinite(ms)) return null;
  const ist = new Date(ms + IST_OFFSET_MS);
  return {
    day: ist.toISOString().slice(0, 10),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
  };
}

/** `31 Dec 2026` for a `yyyy-MM-dd` day; empty when it is missing or not a day. */
export function dayText(day: string | null | undefined): string {
  const short = dayShortText(day);
  return short && day ? `${short}${NBSP}${day.slice(0, 4)}` : '';
}

/** `31 Dec` for a `yyyy-MM-dd` day; empty when it is missing or not a day. */
export function dayShortText(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return '';
  const month = Number(day.slice(5, 7));
  if (month < 1 || month > 12) return '';
  return `${Number(day.slice(8, 10))}${NBSP}${t(MONTHS[month - 1])}`;
}

/** `4:09 pm` for an hour (0 to 23) and a minute. */
export function clockText(hour: number, minute: number): string {
  const suffix = hour < 12 ? t('time.am') : t('time.pm');
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${pad(minute)}${NBSP}${suffix}`;
}

/** `2:30 pm` for a 24-hour `HH:mm` text (a time picker's value); empty when it is not one. */
export function timeOfDayText(time: string | null | undefined): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!match) return '';
  return clockText(Number(match[1]), Number(match[2]));
}

/** `31 Dec 2026`: the India-time day of a server instant; empty when there is none. */
export function dateText(instant: string | number | Date | null | undefined): string {
  return dayText(istParts(instant)?.day);
}

/** `31 Dec`: the India-time day of a server instant, without the year. */
export function dateShortText(instant: string | number | Date | null | undefined): string {
  return dayShortText(istParts(instant)?.day);
}

/** `4:09 pm`: the India time of a server instant; empty when there is none. */
export function timeText(instant: string | number | Date | null | undefined): string {
  const parts = istParts(instant);
  return parts ? clockText(parts.hour, parts.minute) : '';
}

/**
 * `31 Dec, 4:09 pm` in India time for a server instant (`31 Dec 2026, 4:09 pm` with
 * `{ year: true }`); empty when there is none. The break, if the line is short, comes after the
 * comma.
 */
export function dateTimeText(
  instant: string | number | Date | null | undefined,
  options: { year?: boolean } = {},
): string {
  const parts = istParts(instant);
  if (!parts) return '';
  const day = options.year ? dayText(parts.day) : dayShortText(parts.day);
  return `${day}, ${clockText(parts.hour, parts.minute)}`;
}
