/**
 * Server instants (`"2026-12-31T18:30:00Z"`) as the day they fall on in India, the way the web
 * shows them. Pure: no Expo or React Native import.
 */
import { t, type StringId } from '../i18n';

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

/** The IST day (`yyyy-MM-dd`) of an instant, or null when it is missing or not a date. */
export function istDay(instant: string | null | undefined): string | null {
  if (!instant) return null;
  const ms = Date.parse(instant);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** "3 Dec 2026" for an instant; empty when there is none. */
export function instantLabel(instant: string | null | undefined): string {
  const day = istDay(instant);
  if (!day) return '';
  return `${Number(day.slice(8, 10))} ${t(MONTHS[Number(day.slice(5, 7)) - 1])} ${day.slice(0, 4)}`;
}

/** The instant is in the past at `now`. */
export function isPast(instant: string | null | undefined, now: number = Date.now()): boolean {
  if (!instant) return false;
  const ms = Date.parse(instant);
  return Number.isFinite(ms) && ms < now;
}
