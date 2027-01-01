/**
 * Parity (staff, settings): the HR calls this part of Staff adds, spread into the app's one client by
 * `staffParityCalls.ts`. Types copied from the Java DTOs sit in this file, each with the DTO it
 * mirrors named above it. Pure: no Expo or React Native import.
 *
 * Who may call what (checked in the Java services): reading the settings and the set-up status
 * needs any HR permission other than self check-in (`HrPermissionGuard.requireAny`); saving the
 * settings and adding holidays needs MANAGE_SETTINGS; the role grid is the owner's alone, to read
 * and to save (`RolePermissionService`, `requireOwner`: a 403 for everyone else).
 */
import type { HrPermission, SaveHolidayRequest } from './contracts';
import type { StaffIo } from './staffIo';

const enc = encodeURIComponent;

/** (`java.time.DayOfWeek`) */
export type DayOfWeek =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

/** (`PerDayBasis`) The days a monthly salary is divided by. */
export type PerDayBasis = 'CALENDAR_DAYS' | 'FIXED_30' | 'FIXED_26';
/** (`LeaveYearStartMonth`) */
export type LeaveYearStartMonth = 'JANUARY' | 'APRIL';
/** (`ProfessionalTaxState`) The states whose professional tax slabs are built in. */
export type ProfessionalTaxState = 'KARNATAKA' | 'MAHARASHTRA';
/** (`OutsideAction`) What an app check-in does outside the shop radius. */
export type OutsideAction = 'BLOCK' | 'FLAG';
/** (`PayslipLayout`) */
export type PayslipLayout = 'STANDARD' | 'COMPACT';
/** (`PayslipAccent`) */
export type PayslipAccent = 'GREY' | 'NAVY' | 'GREEN' | 'MAROON' | 'PURPLE';

/** (`SalaryStructure`) The shop's salary split; `enabled` switches it on. */
export interface SalaryStructure {
  enabled?: boolean | null;
  /** Basic as a percentage of the month's salary, 1–100. */
  basicPercent: number | null;
  /** HRA as a percentage of Basic, 0–100. */
  hraPercent?: number | null;
  allowances?: { name: string; amount: number }[] | null;
}

/** (`StatutorySettings`) Replaced as a whole on a save. */
export interface StatutorySettings {
  pfEnabled: boolean | null;
  esiEnabled: boolean | null;
  ptEnabled: boolean | null;
  ptState: ProfessionalTaxState | null;
}

/** (`HrSettingsResponse.AwayAlertsDto`) */
export interface AwayAlerts {
  enabled: boolean;
  /** 5–120. */
  awayAfterMinutes: number;
  notifyApprovers: boolean;
  notifyWorker: boolean;
  workHoursOnly: boolean;
}

/** (`HrSettingsResponse.AttendanceCaptureDto`) */
export interface AttendanceCapture {
  selfCheckIn: boolean;
  biometricApp: boolean;
  locationCheck: boolean;
  /** null = the shop's location is not set yet. */
  shopLat: number | null;
  shopLng: number | null;
  /** 30–1,000. */
  radiusMetres: number;
  outsideAction: OutsideAction;
  awayAlerts?: AwayAlerts | null;
}

/** (`PayslipTemplate.Sections`) Which parts the payslip prints. */
export interface PayslipSections {
  shopAddress: boolean;
  designation: boolean;
  joinDate: boolean;
  bankAccount: boolean;
  statutoryIds: boolean;
  dayCounts: boolean;
  employerContributions: boolean;
  advanceBalance: boolean;
  amountInWords: boolean;
  paymentNote: boolean;
}

/** (`PayslipTemplate`) Sent whole on a save; the answer fills in every default. */
export interface PayslipTemplate {
  layout: PayslipLayout;
  accent: PayslipAccent;
  showLogo: boolean;
  showSignature: boolean;
  sections: PayslipSections;
  /** 1–40 characters; blank prints "Payslip". */
  title: string;
  /** Up to 100 characters. */
  headerNote: string | null;
  /** Up to 300 characters. */
  footerNote: string | null;
}

/** (`HrSettings.Shift`) A shift as it is sent: a null part uses the shop's value. */
export interface WorkShift {
  /** null on a new shift; the server gives it an id. */
  id: string | null;
  name: string;
  workStart: string;
  /** Earlier than the start = the next morning (a night shift), at most 16 hours. */
  workEnd: string;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  graceMinutes: number | null;
}

/** (`HrSettingsResponse.ShiftDto`) */
export interface ShiftRow extends WorkShift {
  id: string;
  /** Current employees whose shift today is this one. */
  activeEmployees: number;
}

/** (`HrSettingsResponse`) The whole settings document, defaults filled in. */
export interface HrSettingsDoc {
  /** false = nothing stored yet (these are the starting values). */
  saved: boolean;
  weeklyOffSchedule: { effectiveFrom: string; days: DayOfWeek[] }[] | null;
  currentWeeklyOffDays: DayOfWeek[] | null;
  currentSalaryPeriod: string | null;
  workStart: string | null;
  workEnd: string | null;
  graceMinutes: number | null;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  halfDayBelowHours: number | null;
  overtimeEnabled: boolean | null;
  overtimeMultiplier: number | null;
  perDayBasis: PerDayBasis | null;
  leaveYearStartMonth: LeaveYearStartMonth | null;
  payCycleStartDay: number | null;
  lockReminderDays: number | null;
  reviewDays: number | null;
  salaryStructure: SalaryStructure | null;
  statutory: StatutorySettings | null;
  attendanceCapture: AttendanceCapture | null;
  payslip: PayslipTemplate | null;
  payslipPictures: { logo: boolean; signature: boolean } | null;
  pairedEmployeeCount: number | null;
  shifts: ShiftRow[] | null;
  /** Sent back on a save; null = never saved. A stale one is a 409. */
  revision: number | null;
  updatedAt: string | null;
}

/**
 * (`UpdateHrSettingsRequest`) A partial change: a field left out keeps its value. `breakTime`,
 * `salaryStructure`, `statutory`, `shifts`, `payslip` and `attendanceCapture.awayAlerts` are
 * replaced as a whole when sent.
 */
export interface SaveHrSettingsRequest {
  weeklyOff?: { effectiveFrom: string; days: DayOfWeek[] };
  workStart?: string;
  workEnd?: string;
  graceMinutes?: number;
  /** `{}` turns the break off. */
  breakTime?: {
    breakStart?: string | null;
    breakMinutes?: number | null;
    breakBufferMinutes?: number | null;
  };
  halfDayBelowHours?: number;
  overtimeEnabled?: boolean;
  overtimeMultiplier?: number;
  perDayBasis?: PerDayBasis;
  leaveYearStartMonth?: LeaveYearStartMonth;
  payCycleStartDay?: number;
  lockReminderDays?: number;
  reviewDays?: number;
  salaryStructure?: SalaryStructure;
  statutory?: StatutorySettings;
  attendanceCapture?: {
    biometricApp?: boolean;
    locationCheck?: boolean;
    shopLat?: number;
    shopLng?: number;
    radiusMetres?: number;
    outsideAction?: OutsideAction;
    awayAlerts?: AwayAlerts;
  };
  shifts?: WorkShift[];
  payslip?: PayslipTemplate;
  /** The revision last read; null on the very first save. */
  revision: number | null;
}

/** (`HrSetupStatusResponse`) What the "get started" steps need. */
export interface HrSetupStatus {
  settingsSaved: boolean;
  /** Active employees. */
  employeeCount: number;
  attendanceMarked: boolean;
}

/** The roles with a row in the HR role grid (`HrAccessService.GRID_ROLES`). */
export type HrGridRole = 'ADMIN' | 'MANAGER' | 'CASHIER';

/** (`HrRolePermissionsResponse.Member`) A person with their own permissions instead of the role's. */
export interface HrMemberPermissions {
  userId: string;
  role: HrGridRole;
  permissions: HrPermission[];
}

/** (`HrRolePermissionsResponse`) */
export interface HrRoleGrid {
  roles: Partial<Record<HrGridRole, HrPermission[]>>;
  /** Permission → the permissions it cannot work without. */
  requires: Partial<Record<HrPermission, HrPermission[]>>;
  updatedAt: string | null;
  /** Missing on a server without per-person permissions. */
  members?: HrMemberPermissions[] | null;
}

/** (`UpdateHrRolePermissionsRequest`) A role left out keeps its row. */
export interface SaveHrRoleGridRequest {
  roles: Partial<Record<HrGridRole, HrPermission[]>>;
  /** Every permission the screen shows, so one switched off is a decision. */
  knownPermissions: HrPermission[];
}

/** (`UpdateHrMemberPermissionsRequest`) Both lists are required. */
export interface SaveHrMemberPermissionsRequest {
  permissions: HrPermission[];
  knownPermissions: HrPermission[];
}

/** (`BulkHolidaysResponse`) */
export interface BulkHolidaysResult {
  added: number;
  /** Dates that were holidays already. */
  skipped: number;
}

/** (`ConsentVersions.ConsentVersion`) The text a worker agrees to when a phone is paired. */
export interface AttendanceAppConsent {
  version: number;
  recorded: string[];
  neverRecorded: string[];
  visibility: string[];
}

export interface StaffSettingsCalls {
  /** `GET /hr/settings`, every field (the wave 5 `hrSettings()` types a read-only subset). */
  hrSettingsDoc(): Promise<HrSettingsDoc>;
  /** `PUT /hr/settings` (MANAGE_SETTINGS). 409 = someone else saved first: read again. */
  saveHrSettings(body: SaveHrSettingsRequest): Promise<HrSettingsDoc>;
  /** `GET /hr/setup-status`. */
  hrSetupStatus(): Promise<HrSetupStatus>;
  /** `GET /hr/role-permissions` (owner only). */
  hrRoleGrid(): Promise<HrRoleGrid>;
  /** `PUT /hr/role-permissions` (owner only). */
  saveHrRoleGrid(body: SaveHrRoleGridRequest): Promise<HrRoleGrid>;
  /** `PUT /hr/role-permissions/members/{userId}` (owner only): this person's own permissions. */
  saveHrMemberPermissions(
    userId: string,
    body: SaveHrMemberPermissionsRequest,
  ): Promise<HrRoleGrid>;
  /** `DELETE /hr/role-permissions/members/{userId}` (owner only): back to the role's permissions. */
  resetHrMemberPermissions(userId: string): Promise<HrRoleGrid>;
  /** `POST /hr/holidays/bulk` (MANAGE_SETTINGS): adds the new dates, skips dates already holidays. */
  addHolidays(holidays: SaveHolidayRequest[]): Promise<BulkHolidaysResult>;
  /** `GET /hr/attendance-app/consent/latest`: the newest consent text (no shop data). */
  attendanceAppConsent(): Promise<AttendanceAppConsent>;
}

export function staffSettingsCalls(io: StaffIo): StaffSettingsCalls {
  return {
    hrSettingsDoc: () => io.call<HrSettingsDoc>('GET', '/hr/settings'),
    saveHrSettings: (body) => io.call<HrSettingsDoc>('PUT', '/hr/settings', body),
    hrSetupStatus: () => io.call<HrSetupStatus>('GET', '/hr/setup-status'),
    hrRoleGrid: () => io.call<HrRoleGrid>('GET', '/hr/role-permissions'),
    saveHrRoleGrid: (body) => io.call<HrRoleGrid>('PUT', '/hr/role-permissions', body),
    saveHrMemberPermissions: (userId, body) =>
      io.call<HrRoleGrid>('PUT', `/hr/role-permissions/members/${enc(userId)}`, body),
    resetHrMemberPermissions: (userId) =>
      io.call<HrRoleGrid>('DELETE', `/hr/role-permissions/members/${enc(userId)}`),
    addHolidays: (holidays) =>
      io.call<BulkHolidaysResult>('POST', '/hr/holidays/bulk', { holidays }),
    attendanceAppConsent: () =>
      io.call<AttendanceAppConsent>('GET', '/hr/attendance-app/consent/latest'),
  };
}
