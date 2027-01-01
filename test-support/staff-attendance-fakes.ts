/**
 * Parity (staff, attendance): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type {
  MonthCell,
  MonthRow,
  MonthTotals,
  StaffAttendanceCalls,
} from '../src/api/staffAttendanceCalls';

const never = () => new Promise<never>(() => undefined);

export const NO_TOTALS: MonthTotals = {
  present: 0,
  halfDays: 0,
  absent: 0,
  leave: 0,
  weekOff: 0,
  holiday: 0,
  unmarked: 0,
  lateDays: 0,
  lateFromBreakDays: 0,
  workedMinutes: 0,
  overtimeMinutes: 0,
};

/** A month row for tests: the cells given, the rest of the totals zero. */
export function monthRow(
  cells: MonthCell[],
  totals: Partial<MonthTotals> = {},
  extra: Partial<MonthRow> = {},
): MonthRow {
  return {
    employeeId: 'e1',
    code: 'EMP-001',
    name: 'Ravi Kumar',
    markReasonRequired: false,
    cells,
    totals: { ...NO_TOTALS, ...totals },
    ...extra,
  };
}

export const STAFF_ATTENDANCE_FAKES: Record<keyof StaffAttendanceCalls, unknown> = {
  attendanceMonth: async (period: string) => ({ period, locked: false, dates: [], rows: [] }),
  attendancePunches: async () => [],
  attendanceHistory: async (employeeId: string, date: string) => ({
    employeeId,
    date,
    status: null,
    source: null,
    markedAt: null,
    markedByUserId: null,
    actorName: null,
    events: [],
    shiftName: null,
  }),
  rederiveAttendance: never,
  attendanceAppHealth: async () => ({ alerts: [] }),
  attendanceMonthFile: (period: string) => ({
    url: `https://api.test/hr/attendance/month/export?period=${period}`,
    headers: {},
  }),
  attendanceRequestsPage: async () => ({ items: [], page: 0, size: 50, totalItems: 0, pending: 0 }),
  approveAttendanceRequestWith: never,
  leaveRequestsPage: async () => ({
    items: [],
    page: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
  }),
  leaveBalancesOf: async () => [],
  leaveBalancesFile: (year?: string | null) => ({
    url: `https://api.test/hr/leave-balances/export?year=${year ?? ''}`,
    headers: {},
  }),
};
