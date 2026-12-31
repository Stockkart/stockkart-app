/**
 * Parity (staff, attendance): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { StaffAttendanceCalls } from '../src/api/staffAttendanceCalls';

export const STAFF_ATTENDANCE_FAKES: Record<keyof StaffAttendanceCalls, unknown> = {};
