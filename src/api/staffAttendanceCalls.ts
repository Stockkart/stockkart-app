/**
 * Parity (staff, attendance): the HR calls this part of Staff adds, spread into the app's one client by
 * `staffParityCalls.ts`. Types copied from the Java DTOs sit in this file, each with the DTO it
 * mirrors named above it. Pure: no Expo or React Native import.
 */
import type {
  AttendanceRequest,
  AttendanceRow,
  AttendanceSession,
  DayStatus,
  HrPageMeta,
  LeaveBalanceRow,
  LeaveRequest,
  LeaveRequestStatus,
  SaveDayRow,
} from './contracts';
import type { StaffFile, StaffIo } from './staffIo';

/** (`AttendanceSource`) Where a stored mark came from. */
export type MarkSource = 'MANUAL' | 'BULK_PRESENT' | 'SELF_CHECK_IN' | 'BIOMETRIC_APP' | 'REQUEST';

/** (`PunchFlag`) */
export type PunchFlag =
  | 'OUTSIDE_SHOP'
  | 'LOW_ACCURACY'
  | 'NO_LOCATION'
  | 'LOCKED_PERIOD'
  | 'FAKE_LOCATION'
  | 'RECORDED_OFFLINE';

/** (`PunchSource`) */
export type PunchSource = 'SELF' | 'BIOMETRIC_APP' | 'REQUEST' | 'DEVICE_FILE' | 'BRIDGE';

/** (`MonthRegisterResponse.Cell`) One employee-day of a month; a flag that is false is left out. */
export interface MonthCell {
  status: DayStatus;
  late?: boolean | null;
  halfDayLeave?: boolean | null;
  otherHalf?: DayStatus | null;
  /** The date is after the server's today: an Unmarked future day is blank and not counted. */
  future?: boolean | null;
  /** Left out for a hand mark (MANUAL) and for a day with no stored mark. */
  markSource?: MarkSource | null;
  missingCheckOut?: boolean | null;
  workedMinutes?: number | null;
  lateFromBreak?: boolean | null;
  awayFromShop?: boolean | null;
}

/** (`MonthRegisterResponse.Totals`) Day counts of the month, as the server counts them. */
export interface MonthTotals {
  present: number;
  halfDays: number;
  absent: number;
  leave: number;
  weekOff: number;
  holiday: number;
  unmarked: number;
  lateDays: number;
  lateFromBreakDays: number;
  workedMinutes: number;
  overtimeMinutes: number;
}

/** (`MonthRegisterResponse.Row`) */
export interface MonthRow {
  employeeId: string;
  code: string;
  name: string;
  markReasonRequired: boolean;
  /** In the order of `MonthRegister.dates`. */
  cells: MonthCell[];
  totals: MonthTotals;
}

/** (`MonthRegisterResponse`) `GET /hr/attendance/month`: a calendar month, people × days. */
export interface MonthRegister {
  period: string;
  locked: boolean;
  dates: string[];
  rows: MonthRow[];
}

/** (`AttendanceRowResponse`) The fields of a daily row the wave 5 type left out. */
export interface AttendanceRowMore extends AttendanceRow {
  breakDeductedMinutes?: number | null;
  overtimeMinutes?: number | null;
  markedAt?: string | null;
  punchSource?: PunchSource | null;
  awayMinutes?: number | null;
}

/** (`SaveAttendanceDaysRequest.Row`) A save row that may carry the single in / out pair. */
export interface SaveDayTimesRow extends SaveDayRow {
  inTime?: string | null;
  outTime?: string | null;
}

/** (`PunchResponse`) One stored punch of a day, oldest first. */
export interface DayPunch {
  id: string;
  employeeId: string;
  at: string;
  /** `HH:mm`, Asia/Kolkata. */
  time: string | null;
  localDate: string | null;
  source: PunchSource | null;
  direction: 'IN' | 'OUT';
  distanceMetres: number | null;
  accuracyMetres: number | null;
  flags: PunchFlag[] | null;
  deviceModel: string | null;
}

/** (`AuditEventResponse`) */
export interface DayHistoryEvent {
  action: string;
  actorUserId: string | null;
  actorName: string | null;
  at: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
}

/** (`AttendanceHistoryResponse`) Who marked a day first, and every later change, newest first. */
export interface DayHistory {
  employeeId: string;
  date: string;
  status: DayStatus | null;
  source: MarkSource | null;
  markedAt: string | null;
  markedByUserId: string | null;
  actorName: string | null;
  events: DayHistoryEvent[] | null;
  shiftName: string | null;
}

/** (`RederiveAttendanceResponse`) Days of a salary month worked out again from their punches. */
export interface RederiveResult {
  period: string;
  from: string;
  to: string;
  updated: number;
  unchanged: number;
  handMarked: number;
  skipped: number;
}

/** (`AppHealthResponse.Alert`) */
export interface AppHealthAlert {
  shopId: string;
  rate: number | null;
  failed: number | null;
  attempts: number | null;
  raisedAt: string | null;
}

/** (`AppHealthResponse`) Open "phones could not be verified" alerts; empty when all is well. */
export interface AppHealth {
  alerts: AppHealthAlert[] | null;
}

/** (`AttendanceRequestResponse`) With the decision fields the wave 5 type left out. */
export interface AttendanceRequestFull extends AttendanceRequest {
  approvedCheckIn: string | null;
  approvedCheckOut: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  approvedSessions: AttendanceSession[] | null;
  /** Night hours: a time before this, or earlier than the one before it, is the next morning. */
  nextMorningBefore: string | null;
}

/** (`AttendanceRequestsPageResponse`) */
export interface AttendanceRequestsFullPage {
  items: AttendanceRequestFull[];
  page: number;
  size: number;
  totalItems: number;
  pending: number;
}

/** (`AttendanceRequestStatus`) */
export type AttendanceRequestStatus = AttendanceRequest['status'];

/**
 * (`DecideAttendanceRequestRequest`) Approve: `sessions` win, else `checkIn` / `checkOut` over the
 * asked pair (null = the asked time), else the asked sessions. `{}` = as asked.
 */
export interface DecideAttendanceRequestBody {
  checkIn?: string | null;
  checkOut?: string | null;
  sessions?: AttendanceSession[] | null;
  note?: string | null;
}

/** (`LeaveRequestResponse`) With the decision fields the wave 5 type left out. */
export interface LeaveRequestFull extends LeaveRequest {
  decisionNote: string | null;
  decidedAt: string | null;
  cancelDecisionNote: string | null;
}

/** (`LeaveRequestsPageResponse`) */
export interface LeaveRequestsFullPage {
  items: LeaveRequestFull[];
  page: HrPageMeta;
}

/** The attendance request history asks for 50 at a time (the server's cap). */
export const ATTENDANCE_REQUESTS_PAGE_SIZE = 50;
/** The leave list asks for 50 at a time (the server allows up to 100). */
export const LEAVE_PAGE_SIZE = 50;

export interface StaffAttendanceCalls {
  /** VIEW_ATTENDANCE. A calendar month (`yyyy-MM`); one person's row when `employeeId` is given. */
  attendanceMonth(period: string, employeeId?: string): Promise<MonthRegister>;
  /** VIEW_ATTENDANCE. */
  attendancePunches(employeeId: string, date: string): Promise<DayPunch[]>;
  /** MARK_ATTENDANCE. */
  attendanceHistory(employeeId: string, date: string): Promise<DayHistory>;
  /** MARK_ATTENDANCE. Refused (409) for a finalised or closed salary month. */
  rederiveAttendance(period: string): Promise<RederiveResult>;
  /** VIEW_ATTENDANCE. No plan gate. */
  attendanceAppHealth(): Promise<AppHealth>;
  /** VIEW_ATTENDANCE. The month register as an Excel file. */
  attendanceMonthFile(period: string): StaffFile;
  /** MARK_ATTENDANCE. No status = every request, newest first. */
  attendanceRequestsPage(params: {
    status?: AttendanceRequestStatus | null;
    page?: number;
  }): Promise<AttendanceRequestsFullPage>;
  /** MARK_ATTENDANCE. Approve with corrected times and a note for the worker. */
  approveAttendanceRequestWith(
    id: string,
    body: DecideAttendanceRequestBody,
  ): Promise<AttendanceRequestFull>;
  /** VIEW_ATTENDANCE. No status = every request, latest leave first. */
  leaveRequestsPage(params: {
    status?: LeaveRequestStatus | null;
    employeeId?: string;
    page?: number;
  }): Promise<LeaveRequestsFullPage>;
  /** VIEW_ATTENDANCE. No year = the server's current leave year. */
  leaveBalancesOf(params: {
    year?: string | null;
    employeeId?: string;
  }): Promise<LeaveBalanceRow[]>;
  /** VIEW_ATTENDANCE. The balances of a leave year as an Excel file. */
  leaveBalancesFile(year?: string | null): StaffFile;
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${enc(String(value))}`);
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export function staffAttendanceCalls(io: StaffIo): StaffAttendanceCalls {
  return {
    attendanceMonth: (period, employeeId) =>
      io.call<MonthRegister>('GET', `/hr/attendance/month${query({ period, employeeId })}`),
    async attendancePunches(employeeId, date) {
      return (
        (await io.call<DayPunch[]>(
          'GET',
          `/hr/attendance/punches${query({ employeeId, date })}`,
        )) ?? []
      );
    },
    attendanceHistory: (employeeId, date) =>
      io.call<DayHistory>('GET', `/hr/attendance/history${query({ employeeId, date })}`),
    rederiveAttendance: (period) =>
      io.call<RederiveResult>('POST', `/hr/attendance/rederive${query({ period })}`, {}),
    attendanceAppHealth: () => io.call<AppHealth>('GET', '/hr/attendance-app/health'),
    attendanceMonthFile: (period) =>
      io.download(`/hr/attendance/month/export${query({ period })}`, XLSX),
    attendanceRequestsPage: ({ status, page = 0 }) =>
      io.call<AttendanceRequestsFullPage>(
        'GET',
        `/hr/attendance-requests${query({ status, page, size: ATTENDANCE_REQUESTS_PAGE_SIZE })}`,
      ),
    approveAttendanceRequestWith: (id, body) =>
      io.call<AttendanceRequestFull>('POST', `/hr/attendance-requests/${enc(id)}/approve`, body),
    leaveRequestsPage: ({ status, employeeId, page = 0 }) =>
      io.call<LeaveRequestsFullPage>(
        'GET',
        `/hr/leave-requests${query({ status, employeeId, page, size: LEAVE_PAGE_SIZE })}`,
      ),
    async leaveBalancesOf({ year, employeeId }) {
      return (
        (await io.call<LeaveBalanceRow[]>(
          'GET',
          `/hr/leave-balances${query({ year, employeeId })}`,
        )) ?? []
      );
    },
    leaveBalancesFile: (year) => io.download(`/hr/leave-balances/export${query({ year })}`, XLSX),
  };
}
