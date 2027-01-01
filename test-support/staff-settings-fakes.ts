/**
 * Parity (staff, settings): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { HrSettingsDoc, StaffSettingsCalls } from '../src/api/staffSettingsCalls';

const never = () => new Promise<never>(() => undefined);

/** The settings as a shop that never saved them reads them (the server's defaults). */
export const DEFAULT_SETTINGS: HrSettingsDoc = {
  saved: false,
  weeklyOffSchedule: [{ effectiveFrom: '0000-01', days: ['SUNDAY'] }],
  currentWeeklyOffDays: ['SUNDAY'],
  currentSalaryPeriod: '2026-12',
  workStart: '09:00',
  workEnd: '21:00',
  graceMinutes: 15,
  breakStart: null,
  breakMinutes: null,
  breakBufferMinutes: null,
  halfDayBelowHours: 4,
  overtimeEnabled: false,
  overtimeMultiplier: 1.5,
  perDayBasis: 'CALENDAR_DAYS',
  leaveYearStartMonth: 'JANUARY',
  payCycleStartDay: 1,
  lockReminderDays: 2,
  reviewDays: 3,
  salaryStructure: null,
  statutory: { pfEnabled: false, esiEnabled: false, ptEnabled: false, ptState: null },
  attendanceCapture: {
    selfCheckIn: false,
    biometricApp: false,
    locationCheck: false,
    shopLat: null,
    shopLng: null,
    radiusMetres: 100,
    outsideAction: 'BLOCK',
    awayAlerts: {
      enabled: false,
      awayAfterMinutes: 10,
      notifyApprovers: true,
      notifyWorker: true,
      workHoursOnly: true,
    },
  },
  payslip: {
    layout: 'STANDARD',
    accent: 'GREY',
    showLogo: false,
    showSignature: false,
    sections: {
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
    },
    title: 'Payslip',
    headerNote: null,
    footerNote: null,
  },
  payslipPictures: { logo: false, signature: false },
  pairedEmployeeCount: 0,
  shifts: [],
  revision: null,
  updatedAt: null,
};

/** Saved settings (revision 4) with `extra` on top: what most screen tests start from. */
export function settingsDoc(extra: Partial<HrSettingsDoc> = {}): HrSettingsDoc {
  return { ...DEFAULT_SETTINGS, saved: true, revision: 4, ...extra };
}

export const STAFF_SETTINGS_FAKES: Record<keyof StaffSettingsCalls, unknown> = {
  hrSettingsDoc: async () => DEFAULT_SETTINGS,
  saveHrSettings: never,
  hrSetupStatus: async () => ({ settingsSaved: true, employeeCount: 1, attendanceMarked: true }),
  hrRoleGrid: async () => ({ roles: {}, requires: {}, updatedAt: null, members: [] }),
  saveHrRoleGrid: never,
  saveHrMemberPermissions: never,
  resetHrMemberPermissions: never,
  addHolidays: never,
  attendanceAppConsent: async () => ({
    version: 1,
    recorded: [],
    neverRecorded: [],
    visibility: [],
  }),
};
