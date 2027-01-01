/** Parity (staff): the fake client's answers for the calls in `src/api/staffParityCalls.ts`. */
import type { StaffParityCalls } from '../src/api/staffParityCalls';
import { STAFF_ATTENDANCE_FAKES } from './staff-attendance-fakes';
import { STAFF_PEOPLE_FAKES } from './staff-people-fakes';
import { STAFF_PAY_FAKES } from './staff-pay-fakes';
import { STAFF_SETTINGS_FAKES } from './staff-settings-fakes';

export const STAFF_PARITY_FAKES: Record<keyof StaffParityCalls, unknown> = {
  ...STAFF_ATTENDANCE_FAKES,
  ...STAFF_PEOPLE_FAKES,
  ...STAFF_PAY_FAKES,
  ...STAFF_SETTINGS_FAKES,
};
