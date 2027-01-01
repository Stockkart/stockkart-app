/**
 * HR settings as a phone edits them, one topic at a time: what each small screen shows in one line
 * on the hub, the text a person typed (`…Draft`), what is wrong with it (the server's own limits,
 * `HrSettingsValidator.java`, said per field), and the part of `PUT /hr/settings` it sends. The
 * save is partial: a field a screen does not own is never sent, so it keeps its value. Pure.
 */
import type {
  AttendanceCapture,
  DayOfWeek,
  HrSettingsDoc,
  LeaveYearStartMonth,
  OutsideAction,
  PayslipAccent,
  PayslipLayout,
  PayslipSections,
  PayslipTemplate,
  PerDayBasis,
  ProfessionalTaxState,
  SaveHrSettingsRequest,
} from '../../../api/staffSettingsCalls';
import { t, tn, type StringId } from '../../../i18n';
import { timeOfDayText } from '../../../lib/dateText';
import { dotJoin, nb } from '../../../lib/text';
import { minutesOf, normaliseTime } from '../timeInput';

/** What a screen sends: the settings change without the revision (the save adds it). */
export type SettingsPatch = Omit<SaveHrSettingsRequest, 'revision'>;

/** Messages by field; a field without a problem is left out. */
export type Problems<K extends string> = Partial<Record<K, string>>;

// ---------------------------------------------------------------------------------------------
// numbers as typed

/** A whole number typed in a box, within `min`–`max`; null when it is not one. */
export function wholeIn(text: string, min: number, max: number): number | null {
  const clean = text.trim();
  if (!/^\d{1,4}$/.test(clean)) return null;
  const n = Number(clean);
  return n >= min && n <= max ? n : null;
}

/** A number with up to two decimals; null when it is not one. */
export function decimalOf(text: string): number | null {
  const clean = text.trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) return null;
  return Number(clean);
}

const text = (n: number | null | undefined): string => (n == null ? '' : String(n));

// ---------------------------------------------------------------------------------------------
// days of the week

/** Monday first, the order the server stores them in. */
export const DAYS: readonly DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

const DAY_NAMES: Record<DayOfWeek, StringId> = {
  MONDAY: 'staffSettings.monday',
  TUESDAY: 'staffSettings.tuesday',
  WEDNESDAY: 'staffSettings.wednesday',
  THURSDAY: 'staffSettings.thursday',
  FRIDAY: 'staffSettings.friday',
  SATURDAY: 'staffSettings.saturday',
  SUNDAY: 'staffSettings.sunday',
};

export function dayName(day: DayOfWeek): string {
  return t(DAY_NAMES[day]);
}

/** "Sunday", "Saturday, Sunday" (Monday first); "none" for no day. */
export function daysText(days: readonly DayOfWeek[] | null | undefined): string {
  const chosen = DAYS.filter((d) => (days ?? []).includes(d));
  return chosen.length ? chosen.map(dayName).join(', ') : t('staffSettings.none');
}

/** "9:30 am to 6:30 pm"; an end earlier than the start says "next day". */
export function hoursText(start: string | null | undefined, end: string | null | undefined) {
  const from = minutesOf(start);
  const to = minutesOf(end);
  if (from === null || to === null) return '';
  return t(to < from ? 'staffHours.rangeNextDay' : 'staffHours.range', {
    from: timeOfDayText(start),
    to: timeOfDayText(end),
  });
}

/** The month after a `yyyy-MM` month. */
export function nextMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------------------------
// the break: start + length + buffer (the shop's; a shift reuses the limits)

export const MIN_BREAK_MINUTES = 5;
export const MAX_BREAK_MINUTES = 180;
export const MAX_BREAK_BUFFER_MINUTES = 60;

/** "30 min break from 1:00 pm"; "No break" when there is none. */
export function breakText(start: string | null | undefined, minutes: number | null | undefined) {
  return start && minutes != null
    ? t('staffHours.breakLine', { minutes, from: timeOfDayText(start) })
    : t('staffHours.noBreak');
}

// ---------------------------------------------------------------------------------------------
// shop days and hours (weekly off, opening hours, late mark, half day, break)

export const MAX_GRACE_MINUTES = 240;

export interface HoursDraft {
  weeklyOff: DayOfWeek[];
  /** `yyyy-MM` the changed weekly off starts in (sent only when the days changed). */
  weeklyOffFrom: string;
  workStart: string;
  workEnd: string;
  grace: string;
  halfDay: string;
  hasBreak: boolean;
  breakStart: string;
  breakMinutes: string;
  breakBuffer: string;
}

export type HoursField =
  | 'weeklyOff'
  | 'workStart'
  | 'workEnd'
  | 'grace'
  | 'halfDay'
  | 'breakStart'
  | 'breakMinutes'
  | 'breakBuffer';

export function hoursDraftOf(doc: HrSettingsDoc, thisMonth: string): HoursDraft {
  return {
    weeklyOff: [...(doc.currentWeeklyOffDays ?? ['SUNDAY'])],
    weeklyOffFrom: thisMonth,
    workStart: doc.workStart ?? '09:00',
    workEnd: doc.workEnd ?? '21:00',
    grace: text(doc.graceMinutes ?? 15),
    halfDay: text(doc.halfDayBelowHours ?? 4),
    hasBreak: doc.breakStart != null,
    breakStart: doc.breakStart ?? '',
    breakMinutes: text(doc.breakMinutes),
    breakBuffer: text(doc.breakBufferMinutes),
  };
}

export function sameDays(a: readonly DayOfWeek[], b: readonly DayOfWeek[]): boolean {
  return a.length === b.length && a.every((d) => b.includes(d));
}

/** The days with `day` switched, kept Monday first. */
export function toggleDay(days: readonly DayOfWeek[], day: DayOfWeek): DayOfWeek[] {
  return DAYS.filter((d) => (d === day ? !days.includes(d) : days.includes(d)));
}

export function weeklyOffChanged(d: HoursDraft, doc: HrSettingsDoc): boolean {
  return !sameDays(d.weeklyOff, doc.currentWeeklyOffDays ?? ['SUNDAY']);
}

export function hoursProblems(d: HoursDraft): Problems<HoursField> {
  const out: Problems<HoursField> = {};
  if (d.weeklyOff.length === 0) out.weeklyOff = t('staffHours.offNeeded');
  else if (d.weeklyOff.length === 7) out.weeklyOff = t('staffHours.offAll');
  const start = normaliseTime(d.workStart);
  const end = normaliseTime(d.workEnd);
  if (!start) out.workStart = t('staffTime.bad');
  if (!end) out.workEnd = t('staffTime.bad');
  else if (start && start >= end) out.workEnd = t('staffHours.endAfterStart');
  if (wholeIn(d.grace, 0, MAX_GRACE_MINUTES) === null)
    out.grace = t('staffHours.graceWrong', { max: MAX_GRACE_MINUTES });
  const half = decimalOf(d.halfDay);
  if (half === null || half <= 0 || half >= 24) out.halfDay = t('staffHours.halfDayWrong');
  if (d.hasBreak) {
    const from = normaliseTime(d.breakStart);
    const minutes = wholeIn(d.breakMinutes, MIN_BREAK_MINUTES, MAX_BREAK_MINUTES);
    const buffer = d.breakBuffer.trim() ? wholeIn(d.breakBuffer, 0, MAX_BREAK_BUFFER_MINUTES) : 0;
    if (!from) out.breakStart = t('staffTime.bad');
    if (minutes === null)
      out.breakMinutes = t('staffHours.breakLengthWrong', {
        min: MIN_BREAK_MINUTES,
        max: MAX_BREAK_MINUTES,
      });
    if (buffer === null)
      out.breakBuffer = t('staffHours.breakBufferWrong', { max: MAX_BREAK_BUFFER_MINUTES });
    if (from && minutes !== null && buffer !== null) {
      // The server's rule: the break and its buffer end before midnight.
      if ((minutesOf(from) ?? 0) + minutes + buffer >= 24 * 60)
        out.breakStart = t('staffHours.breakPastMidnight');
    }
  }
  return out;
}

/** Call after `hoursProblems` found nothing. */
export function hoursPatch(d: HoursDraft, doc: HrSettingsDoc): SettingsPatch {
  const patch: SettingsPatch = {
    workStart: normaliseTime(d.workStart) ?? '',
    workEnd: normaliseTime(d.workEnd) ?? '',
    graceMinutes: Number(d.grace.trim()),
    halfDayBelowHours: Number(d.halfDay.trim()),
  };
  // Every weekly-off change adds a dated entry to the schedule: sent only when the days changed.
  if (weeklyOffChanged(d, doc))
    patch.weeklyOff = { effectiveFrom: d.weeklyOffFrom, days: [...d.weeklyOff] };
  const next = d.hasBreak
    ? {
        breakStart: normaliseTime(d.breakStart),
        breakMinutes: Number(d.breakMinutes.trim()),
        breakBufferMinutes: d.breakBuffer.trim() ? Number(d.breakBuffer.trim()) : 0,
      }
    : null;
  const was =
    doc.breakStart != null
      ? {
          breakStart: doc.breakStart,
          breakMinutes: doc.breakMinutes,
          breakBufferMinutes: doc.breakBufferMinutes ?? 0,
        }
      : null;
  // The break is replaced as a whole, so it is sent only when it changed; `{}` turns it off.
  if (JSON.stringify(next) !== JSON.stringify(was)) patch.breakTime = next ?? {};
  return patch;
}

/** "9:00 am to 9:00 pm · Sunday off" for the hub. */
export function hoursLine(doc: HrSettingsDoc): string {
  return dotJoin(
    hoursText(doc.workStart, doc.workEnd),
    nb(t('staffHours.offLine', { days: daysText(doc.currentWeeklyOffDays) })),
  );
}

// ---------------------------------------------------------------------------------------------
// pay rules (overtime, a day's pay)

const BASIS_LABELS: Record<PerDayBasis, StringId> = {
  CALENDAR_DAYS: 'staffPayRules.basisCalendar',
  FIXED_30: 'staffPayRules.basis30',
  FIXED_26: 'staffPayRules.basis26',
};

export const PER_DAY_BASES: readonly PerDayBasis[] = ['CALENDAR_DAYS', 'FIXED_30', 'FIXED_26'];

export function basisLabel(basis: PerDayBasis): string {
  return t(BASIS_LABELS[basis]);
}

export interface PayRulesDraft {
  overtime: boolean;
  multiplier: string;
  basis: PerDayBasis;
}

export function payRulesDraftOf(doc: HrSettingsDoc): PayRulesDraft {
  return {
    overtime: doc.overtimeEnabled ?? false,
    multiplier: text(doc.overtimeMultiplier ?? 1.5),
    basis: doc.perDayBasis ?? 'CALENDAR_DAYS',
  };
}

export function payRulesProblems(d: PayRulesDraft): Problems<'multiplier'> {
  const rate = decimalOf(d.multiplier);
  // Checked even with overtime off: the stored rate is sent back and must stay valid.
  return rate === null || rate < 1 || rate > 5
    ? { multiplier: t('staffPayRules.multiplierWrong') }
    : {};
}

export function payRulesPatch(d: PayRulesDraft): SettingsPatch {
  return {
    overtimeEnabled: d.overtime,
    overtimeMultiplier: Number(d.multiplier.trim()),
    perDayBasis: d.basis,
  };
}

/** "Overtime at 1.5 times · Days in the month" for the hub. */
export function payRulesLine(doc: HrSettingsDoc): string {
  return dotJoin(
    doc.overtimeEnabled
      ? t('staffPayRules.overtimeOnLine', { rate: doc.overtimeMultiplier ?? 1.5 })
      : t('staffPayRules.overtimeOffLine'),
    nb(basisLabel(doc.perDayBasis ?? 'CALENDAR_DAYS')),
  );
}

// ---------------------------------------------------------------------------------------------
// the salary month (start day, reminder, review)

export const MAX_LOCK_REMINDER_DAYS = 7;
export const MAX_REVIEW_DAYS = 10;

export interface SalaryMonthDraft {
  startDay: string;
  remindDays: string;
  reviewDays: string;
}

export function salaryMonthDraftOf(doc: HrSettingsDoc): SalaryMonthDraft {
  return {
    startDay: text(doc.payCycleStartDay ?? 1),
    remindDays: text(doc.lockReminderDays ?? 2),
    reviewDays: text(doc.reviewDays ?? 3),
  };
}

export function salaryMonthProblems(d: SalaryMonthDraft): Problems<keyof SalaryMonthDraft> {
  const out: Problems<keyof SalaryMonthDraft> = {};
  if (wholeIn(d.startDay, 1, 28) === null) out.startDay = t('staffSalaryMonth.startWrong');
  if (wholeIn(d.remindDays, 0, MAX_LOCK_REMINDER_DAYS) === null)
    out.remindDays = t('staffSalaryMonth.remindWrong', { max: MAX_LOCK_REMINDER_DAYS });
  if (wholeIn(d.reviewDays, 1, MAX_REVIEW_DAYS) === null)
    out.reviewDays = t('staffSalaryMonth.reviewWrong', { max: MAX_REVIEW_DAYS });
  return out;
}

export function salaryMonthPatch(d: SalaryMonthDraft): SettingsPatch {
  return {
    payCycleStartDay: Number(d.startDay.trim()),
    lockReminderDays: Number(d.remindDays.trim()),
    reviewDays: Number(d.reviewDays.trim()),
  };
}

/** "Starts on day 26 of the month" / "The calendar month" for the hub. */
export function salaryMonthLine(doc: HrSettingsDoc): string {
  const day = doc.payCycleStartDay ?? 1;
  return day <= 1 ? t('staffSalaryMonth.calendarLine') : t('staffSalaryMonth.dayLine', { day });
}

// ---------------------------------------------------------------------------------------------
// the leave year

export const LEAVE_YEAR_STARTS: readonly LeaveYearStartMonth[] = ['JANUARY', 'APRIL'];

export function leaveYearLabel(month: LeaveYearStartMonth | null | undefined): string {
  return t(month === 'APRIL' ? 'staffLeaveTypes.yearApril' : 'staffLeaveTypes.yearJanuary');
}

// ---------------------------------------------------------------------------------------------
// the salary split (Basic, HRA, fixed allowances)

export const MAX_ALLOWANCES = 10;
export const MAX_ALLOWANCE_NAME = 40;
const MAX_ALLOWANCE_AMOUNT = 10_000_000;

export interface SplitDraft {
  enabled: boolean;
  basic: string;
  hra: string;
  allowances: { name: string; amount: string }[];
}

export function splitDraftOf(doc: HrSettingsDoc): SplitDraft {
  const s = doc.salaryStructure;
  return {
    enabled: Boolean(s?.enabled),
    basic: text(s?.basicPercent ?? 50),
    hra: text(s?.hraPercent ?? 0),
    allowances: (s?.allowances ?? []).map((a) => ({ name: a.name, amount: text(a.amount) })),
  };
}

/**
 * The server's rules (`SalaryStructures.validate`). `allowances` holds the first allowance that
 * is wrong. Checked with the split off too: the values are stored so switching on starts from them.
 */
export function splitProblems(d: SplitDraft): Problems<'basic' | 'hra' | 'allowances'> {
  const out: Problems<'basic' | 'hra' | 'allowances'> = {};
  const basic = wholeIn(d.basic, 1, 100);
  const hra = d.hra.trim() ? wholeIn(d.hra, 0, 100) : 0;
  if (basic === null) out.basic = t('staffSplit.basicWrong');
  if (hra === null) out.hra = t('staffSplit.hraWrong');
  if (basic !== null && hra !== null && basic * (100 + hra) > 10000)
    out.hra = t('staffSplit.tooMuch');
  const seen = new Set<string>();
  for (const a of d.allowances) {
    const name = a.name.trim();
    const amount = decimalOf(a.amount);
    if (!name) out.allowances = t('staffSplit.allowanceNameNeeded');
    else if (seen.has(name.toLowerCase()))
      out.allowances = t('staffSplit.allowanceTwice', { name });
    else if (amount === null || amount <= 0 || amount > MAX_ALLOWANCE_AMOUNT)
      out.allowances = t('staffSplit.allowanceAmountWrong', { name });
    if (out.allowances) break;
    seen.add(name.toLowerCase());
  }
  return out;
}

export function splitPatch(d: SplitDraft): SettingsPatch {
  return {
    salaryStructure: {
      enabled: d.enabled,
      basicPercent: Number(d.basic.trim()),
      hraPercent: d.hra.trim() ? Number(d.hra.trim()) : 0,
      allowances: d.allowances.map((a) => ({
        name: a.name.trim(),
        amount: Number(a.amount.trim()),
      })),
    },
  };
}

/** "Basic 50% · HRA 40% of Basic · 2 allowances" / "Off: pay is one amount" for the hub. */
export function splitLine(doc: HrSettingsDoc): string {
  const s = doc.salaryStructure;
  if (!s?.enabled) return t('staffSplit.offLine');
  const allowances = s.allowances?.length ?? 0;
  return dotJoin(
    t('staffSplit.basicLine', { percent: s.basicPercent ?? 0 }),
    s.hraPercent ? t('staffSplit.hraLine', { percent: s.hraPercent }) : null,
    allowances > 0 ? nb(tn('staffSplit.allowancesLine', allowances)) : null,
  );
}

// ---------------------------------------------------------------------------------------------
// PF, ESI and professional tax

export const PT_STATES: readonly ProfessionalTaxState[] = ['KARNATAKA', 'MAHARASHTRA'];

const PT_STATE_LABELS: Record<ProfessionalTaxState, StringId> = {
  KARNATAKA: 'staffStatutory.karnataka',
  MAHARASHTRA: 'staffStatutory.maharashtra',
};
const PT_STATE_SLABS: Record<ProfessionalTaxState, StringId> = {
  KARNATAKA: 'staffStatutory.karnatakaSlabs',
  MAHARASHTRA: 'staffStatutory.maharashtraSlabs',
};

export function ptStateLabel(state: ProfessionalTaxState): string {
  return t(PT_STATE_LABELS[state]);
}

export function ptStateSlabs(state: ProfessionalTaxState): string {
  return t(PT_STATE_SLABS[state]);
}

export interface StatutoryDraft {
  pf: boolean;
  esi: boolean;
  pt: boolean;
  state: ProfessionalTaxState | null;
}

export function statutoryDraftOf(doc: HrSettingsDoc): StatutoryDraft {
  const s = doc.statutory;
  return {
    pf: Boolean(s?.pfEnabled),
    esi: Boolean(s?.esiEnabled),
    pt: Boolean(s?.ptEnabled),
    state: s?.ptState ?? null,
  };
}

export function statutoryProblems(d: StatutoryDraft): Problems<'state'> {
  return d.pt && !d.state ? { state: t('staffStatutory.stateNeeded') } : {};
}

export function statutoryPatch(d: StatutoryDraft): SettingsPatch {
  return {
    statutory: { pfEnabled: d.pf, esiEnabled: d.esi, ptEnabled: d.pt, ptState: d.state },
  };
}

/** "PF on · ESI off · Professional tax off" for the hub. */
export function statutoryLine(doc: HrSettingsDoc): string {
  const s = doc.statutory;
  const word = (on: boolean | null | undefined) =>
    on ? t('staffSettings.on') : t('staffSettings.off');
  return t('staffSettings.statutory', {
    pf: word(s?.pfEnabled).toLowerCase(),
    esi: word(s?.esiEnabled).toLowerCase(),
    pt: word(s?.ptEnabled).toLowerCase(),
  });
}

// ---------------------------------------------------------------------------------------------
// attendance capture (the Stockkart Team app's check-in)

export const MIN_RADIUS_METRES = 30;
export const MAX_RADIUS_METRES = 1000;
export const MIN_AWAY_MINUTES = 5;
export const MAX_AWAY_MINUTES = 120;

export interface CaptureDraft {
  app: boolean;
  locationCheck: boolean;
  radius: string;
  outside: OutsideAction;
  away: boolean;
  awayMinutes: string;
  notifyApprovers: boolean;
  notifyWorker: boolean;
  workHoursOnly: boolean;
}

export function captureDraftOf(doc: HrSettingsDoc): CaptureDraft {
  const c = doc.attendanceCapture;
  const a = c?.awayAlerts;
  return {
    app: c?.biometricApp ?? false,
    locationCheck: c?.locationCheck ?? false,
    radius: text(c?.radiusMetres ?? 100),
    outside: c?.outsideAction ?? 'BLOCK',
    away: a?.enabled ?? false,
    awayMinutes: text(a?.awayAfterMinutes ?? 10),
    notifyApprovers: a?.notifyApprovers ?? true,
    notifyWorker: a?.notifyWorker ?? true,
    workHoursOnly: a?.workHoursOnly ?? true,
  };
}

/** The shop's own location is stored (it is set on the computer, standing in the shop). */
export function hasShopLocation(capture: AttendanceCapture | null | undefined): boolean {
  return capture?.shopLat != null && capture?.shopLng != null;
}

/** The location check limits app check-ins, so it counts only while the app is on. */
export function locationOn(d: CaptureDraft): boolean {
  return d.app && d.locationCheck;
}

/** Why away alerts cannot be on yet, first missing thing first; null when they can. */
export function awayBlocked(d: CaptureDraft, hasShop: boolean): string | null {
  if (!d.app) return t('staffCapture.awayNeedsApp');
  if (!locationOn(d)) return t('staffCapture.awayNeedsLocation');
  if (!hasShop) return t('staffCapture.awayNeedsShop');
  return null;
}

export function captureProblems(
  d: CaptureDraft,
  hasShop: boolean,
): Problems<'radius' | 'awayMinutes'> {
  const out: Problems<'radius' | 'awayMinutes'> = {};
  if (locationOn(d) && wholeIn(d.radius, MIN_RADIUS_METRES, MAX_RADIUS_METRES) === null)
    out.radius = t('staffCapture.radiusWrong', { min: MIN_RADIUS_METRES });
  if (
    d.away &&
    awayBlocked(d, hasShop) === null &&
    wholeIn(d.awayMinutes, MIN_AWAY_MINUTES, MAX_AWAY_MINUTES) === null
  )
    out.awayMinutes = t('staffCapture.awayMinutesWrong', {
      min: MIN_AWAY_MINUTES,
      max: MAX_AWAY_MINUTES,
    });
  return out;
}

export function capturePatch(d: CaptureDraft, doc: HrSettingsDoc): SettingsPatch {
  const hasShop = hasShopLocation(doc.attendanceCapture);
  const change: NonNullable<SettingsPatch['attendanceCapture']> = {
    biometricApp: d.app,
    locationCheck: locationOn(d),
    outsideAction: d.outside,
  };
  const radius = wholeIn(d.radius, MIN_RADIUS_METRES, MAX_RADIUS_METRES);
  if (radius !== null) change.radiusMetres = radius;
  const was = captureDraftOf(doc);
  const awayOn = d.away && awayBlocked(d, hasShop) === null;
  const awayChanged =
    awayOn !== was.away ||
    d.awayMinutes.trim() !== was.awayMinutes ||
    d.notifyApprovers !== was.notifyApprovers ||
    d.notifyWorker !== was.notifyWorker ||
    d.workHoursOnly !== was.workHoursOnly;
  // Away alerts are replaced as a whole, and sending them makes the server check what they
  // need: sent only when changed here.
  if (awayChanged)
    change.awayAlerts = {
      enabled: awayOn,
      awayAfterMinutes:
        wholeIn(d.awayMinutes, MIN_AWAY_MINUTES, MAX_AWAY_MINUTES) ??
        doc.attendanceCapture?.awayAlerts?.awayAfterMinutes ??
        10,
      notifyApprovers: d.notifyApprovers,
      notifyWorker: d.notifyWorker,
      workHoursOnly: d.workHoursOnly,
    };
  return { attendanceCapture: change };
}

/** "App check-in on · only inside the shop · 2 phones paired" for the hub. */
export function captureLine(doc: HrSettingsDoc): string {
  const c = doc.attendanceCapture;
  const paired = doc.pairedEmployeeCount ?? 0;
  return dotJoin(
    c?.biometricApp ? t('staffCapture.appOnLine') : t('staffCapture.appOffLine'),
    c?.biometricApp && c.locationCheck ? t('staffCapture.insideLine') : null,
    paired > 0 ? nb(tn('staffCapture.pairedLine', paired)) : null,
  );
}

// ---------------------------------------------------------------------------------------------
// payslip options (everything the payslip card edits except the preview)

export const MAX_PAYSLIP_TITLE = 40;
export const MAX_PAYSLIP_HEADER_NOTE = 100;
export const MAX_PAYSLIP_FOOTER_NOTE = 300;

export const PAYSLIP_LAYOUTS: readonly PayslipLayout[] = ['STANDARD', 'COMPACT'];
export const PAYSLIP_ACCENTS: readonly PayslipAccent[] = [
  'GREY',
  'NAVY',
  'GREEN',
  'MAROON',
  'PURPLE',
];

const LAYOUT_LABELS: Record<PayslipLayout, StringId> = {
  STANDARD: 'staffPayslip.layoutStandard',
  COMPACT: 'staffPayslip.layoutCompact',
};
const ACCENT_LABELS: Record<PayslipAccent, StringId> = {
  GREY: 'staffPayslip.grey',
  NAVY: 'staffPayslip.navy',
  GREEN: 'staffPayslip.green',
  MAROON: 'staffPayslip.maroon',
  PURPLE: 'staffPayslip.purple',
};

export function layoutLabel(layout: PayslipLayout): string {
  return t(LAYOUT_LABELS[layout]);
}

export function accentLabel(accent: PayslipAccent): string {
  return t(ACCENT_LABELS[accent]);
}

/** The show / hide switches in the order the payslip prints them. */
export const PAYSLIP_SECTIONS: ReadonlyArray<{ key: keyof PayslipSections; label: StringId }> = [
  { key: 'shopAddress', label: 'staffPayslip.shopAddress' },
  { key: 'designation', label: 'staffPayslip.designation' },
  { key: 'joinDate', label: 'staffPayslip.joinDate' },
  { key: 'bankAccount', label: 'staffPayslip.bankAccount' },
  { key: 'statutoryIds', label: 'staffPayslip.statutoryIds' },
  { key: 'dayCounts', label: 'staffPayslip.dayCounts' },
  { key: 'employerContributions', label: 'staffPayslip.employerContributions' },
  { key: 'advanceBalance', label: 'staffPayslip.advanceBalance' },
  { key: 'amountInWords', label: 'staffPayslip.amountInWords' },
  { key: 'paymentNote', label: 'staffPayslip.paymentNote' },
];

const DEFAULT_SECTIONS: PayslipSections = {
  shopAddress: true,
  designation: true,
  joinDate: false,
  bankAccount: false,
  statutoryIds: true,
  dayCounts: true,
  employerContributions: true,
  advanceBalance: true,
  amountInWords: true,
  paymentNote: true,
};

/** The stored template with every field filled in (the server's defaults, `PayslipTemplates`). */
export function payslipOf(doc: HrSettingsDoc): PayslipTemplate {
  const p = doc.payslip;
  return {
    layout: p?.layout ?? 'STANDARD',
    accent: p?.accent ?? 'GREY',
    showLogo: p?.showLogo ?? false,
    showSignature: p?.showSignature ?? false,
    sections: { ...DEFAULT_SECTIONS, ...(p?.sections ?? {}) },
    title: p?.title?.trim() ? p.title : t('staffPayslip.defaultTitle'),
    headerNote: p?.headerNote ?? null,
    footerNote: p?.footerNote ?? null,
  };
}

const length = (value: string | null | undefined) => [...(value ?? '').trim()].length;

export function payslipProblems(
  p: PayslipTemplate,
): Problems<'title' | 'headerNote' | 'footerNote'> {
  const out: Problems<'title' | 'headerNote' | 'footerNote'> = {};
  if (length(p.title) > MAX_PAYSLIP_TITLE)
    out.title = t('staffPayslip.tooLong', { max: MAX_PAYSLIP_TITLE });
  if (length(p.headerNote) > MAX_PAYSLIP_HEADER_NOTE)
    out.headerNote = t('staffPayslip.tooLong', { max: MAX_PAYSLIP_HEADER_NOTE });
  if (length(p.footerNote) > MAX_PAYSLIP_FOOTER_NOTE)
    out.footerNote = t('staffPayslip.tooLong', { max: MAX_PAYSLIP_FOOTER_NOTE });
  return out;
}

/** The template is sent whole: texts trimmed, a blank note left out. */
export function payslipPatch(p: PayslipTemplate): SettingsPatch {
  const note = (v: string | null) => (v?.trim() ? v.trim() : null);
  return {
    payslip: {
      ...p,
      title: p.title.trim(),
      headerNote: note(p.headerNote),
      footerNote: note(p.footerNote),
    },
  };
}

/** "Standard · Navy · 8 of 10 parts shown" for the hub. */
export function payslipLine(doc: HrSettingsDoc): string {
  const p = payslipOf(doc);
  const shown = PAYSLIP_SECTIONS.filter((s) => p.sections[s.key]).length;
  return dotJoin(
    layoutLabel(p.layout),
    accentLabel(p.accent),
    nb(t('staffPayslip.partsLine', { shown, all: PAYSLIP_SECTIONS.length })),
  );
}
