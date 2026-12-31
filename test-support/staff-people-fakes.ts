/**
 * Parity (staff, people): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { StaffPeopleCalls } from '../src/api/staffPeopleCalls';

export const STAFF_PEOPLE_FAKES: Record<keyof StaffPeopleCalls, unknown> = {};
