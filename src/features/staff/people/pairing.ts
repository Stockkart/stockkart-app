/**
 * The Attendance app pairing as the phone words it (the web's `EmployeePairingCard`): the paired
 * line ("Redmi Note 11 · since 3 Apr 2025 · last punch today 9:12 am"), the code in two groups
 * so it is easy to read out, and the time left before a code runs out (15 minutes). Pure.
 */
import type { PairingState } from '../../../api/staffPeopleCalls';
import { t } from '../../../i18n';
import { dateText, timeText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';
import { todayIst } from '../../../lib/today';

/** While a code is on screen the pairing is read again this often, to notice the phone pairing. */
export const PAIRED_POLL_MS = 10_000;

/** "Redmi Note 11 · since 3 Apr 2025 · last punch today 9:12 am" (or "no punches yet"). */
export function pairedLine(state: PairingState, now: number = Date.now()): string {
  let punch = t('staffPersonPhone.noPunches');
  if (state.lastPunchAt) {
    const sameDay = todayIst(new Date(state.lastPunchAt).getTime()) === todayIst(now);
    punch = sameDay
      ? t('staffPersonPhone.lastPunchToday', { time: timeText(state.lastPunchAt) })
      : t('staffPersonPhone.lastPunch', {
          date: dateText(state.lastPunchAt),
          time: timeText(state.lastPunchAt),
        });
  }
  return dotJoin(
    state.phoneModel || t('staffPersonPhone.unknownPhone'),
    state.pairedAt ? t('staffPersonPhone.since', { date: dateText(state.pairedAt) }) : null,
    punch,
  );
}

/** `ABCDEFGH` → `ABCD-EFGH`. */
export function groupedCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Whole seconds until `expiresAt`, never negative. */
export function secondsLeft(expiresAt: string, now: number = Date.now()): number {
  const end = new Date(expiresAt).getTime();
  return Number.isNaN(end) ? 0 : Math.max(0, Math.floor((end - now) / 1000));
}

/** 870 → "14:30". */
export function countdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A code made earlier (on the computer, or before leaving this screen) that is still valid. */
export function pendingUntil(state: PairingState | null, now: number = Date.now()): string | null {
  const expiresAt = state?.pendingCode?.expiresAt;
  return expiresAt && secondsLeft(expiresAt, now) > 0 ? timeText(expiresAt) : null;
}

/** The new phone has finished pairing: `pairedAt` is not what it was when the code was made. */
export function newlyPaired(state: PairingState | null, pairedAtBefore: string | null): boolean {
  return state?.state === 'PAIRED' && (state.pairedAt ?? null) !== pairedAtBefore;
}
