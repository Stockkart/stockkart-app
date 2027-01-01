/**
 * A leave type as the phone edits it: name, paid or unpaid, days a year (blank = no limit), how
 * someone who joins during the leave year gets those days, the most days in a row, and On / Off.
 * That is everything the server stores on a type (`SaveLeaveTypeRequest`, `LeaveTypeValidator`):
 * there is no delete, no carry forward and no encashment. The `PUT` replaces name, paid, days a
 * year and days in a row, and keeps the join rule and On / Off when they are sent as null. Pure.
 */
import type { LeaveJoinRule, LeaveType, SaveLeaveTypeRequest } from '../../../api/contracts';
import { t, tn, type StringId } from '../../../i18n';
import { dotJoin, nb } from '../../../lib/text';
import { wholeIn, type Problems } from './settingsRules';

export const MAX_TYPE_NAME = 50;
export const MAX_IN_ROW = 90;

/** In the order offered; MONTHLY is what a new type starts with. */
export const JOIN_RULES: readonly LeaveJoinRule[] = ['MONTHLY', 'QUARTERLY', 'FULL', 'DAILY'];

const JOIN_LABELS: Record<LeaveJoinRule, { label: StringId; hint: StringId }> = {
  MONTHLY: { label: 'staffLeaveType.ruleMonthly', hint: 'staffLeaveType.ruleMonthlyHint' },
  QUARTERLY: { label: 'staffLeaveType.ruleQuarterly', hint: 'staffLeaveType.ruleQuarterlyHint' },
  FULL: { label: 'staffLeaveType.ruleFull', hint: 'staffLeaveType.ruleFullHint' },
  DAILY: { label: 'staffLeaveType.ruleDaily', hint: 'staffLeaveType.ruleDailyHint' },
};

export function joinRuleLabel(rule: LeaveJoinRule): string {
  return t(JOIN_LABELS[rule].label);
}

export function joinRuleHint(rule: LeaveJoinRule): string {
  return t(JOIN_LABELS[rule].hint);
}

export interface LeaveTypeDraft {
  name: string;
  paid: boolean;
  /** Blank = no limit. */
  quota: string;
  joinRule: LeaveJoinRule;
  /** Blank = no limit. */
  maxInRow: string;
  active: boolean;
}

export const NEW_LEAVE_TYPE: LeaveTypeDraft = {
  name: '',
  paid: true,
  quota: '',
  joinRule: 'MONTHLY',
  maxInRow: '',
  active: true,
};

export function leaveTypeDraftOf(lt: LeaveType): LeaveTypeDraft {
  return {
    name: lt.name,
    paid: lt.paid ?? false,
    quota: lt.yearlyQuotaDays == null ? '' : String(lt.yearlyQuotaDays),
    // A type saved before the rules existed is worked out by day.
    joinRule: lt.joinRule ?? 'DAILY',
    maxInRow: lt.maxConsecutiveDays == null ? '' : String(lt.maxConsecutiveDays),
    active: lt.active !== false,
  };
}

/** Days a year as typed: blank = no limit (null); 0–366 in half days; undefined = not that. */
export function quotaOf(typed: string): number | null | undefined {
  const clean = typed.trim();
  if (!clean) return null;
  if (!/^\d{1,3}(\.5|\.0)?$/.test(clean)) return undefined;
  const n = Number(clean);
  return n <= 366 ? n : undefined;
}

export function leaveTypeProblems(d: LeaveTypeDraft): Problems<'name' | 'quota' | 'maxInRow'> {
  const out: Problems<'name' | 'quota' | 'maxInRow'> = {};
  const name = d.name.trim();
  if (!name) out.name = t('staffSettings.typeNameNeeded');
  else if (name.length > MAX_TYPE_NAME)
    out.name = t('staffLeaveType.nameLong', { max: MAX_TYPE_NAME });
  if (quotaOf(d.quota) === undefined) out.quota = t('staffSettings.quotaWrong');
  if (d.maxInRow.trim() && wholeIn(d.maxInRow, 1, MAX_IN_ROW) === null)
    out.maxInRow = t('staffLeaveType.inRowWrong', { max: MAX_IN_ROW });
  return out;
}

/** Call after `leaveTypeProblems` found nothing. */
export function leaveTypeBody(d: LeaveTypeDraft): SaveLeaveTypeRequest {
  return {
    name: d.name.trim(),
    paid: d.paid,
    yearlyQuotaDays: quotaOf(d.quota) ?? null,
    joinRule: d.joinRule,
    maxConsecutiveDays: d.maxInRow.trim() ? Number(d.maxInRow.trim()) : null,
    active: d.active,
  };
}

/** "Paid · 12 days a year · up to 3 in a row · Off" for the list ("Off" only when it is). */
export function leaveTypeLine(lt: LeaveType): string {
  return dotJoin(
    lt.paid === false ? t('staffSettings.unpaid') : t('staffSettings.paid'),
    lt.yearlyQuotaDays != null
      ? nb(tn('staffSettings.daysAYear', lt.yearlyQuotaDays, { days: lt.yearlyQuotaDays }))
      : nb(t('staffSettings.noLimit')),
    lt.maxConsecutiveDays != null
      ? nb(t('staffLeaveType.inRowLine', { days: lt.maxConsecutiveDays }))
      : null,
    lt.active === false ? t('staffSettings.off') : null,
  );
}
