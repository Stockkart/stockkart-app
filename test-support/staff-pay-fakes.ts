/**
 * Parity (staff, pay): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { StaffPayCalls } from '../src/api/staffPayCalls';

export const STAFF_PAY_FAKES: Record<keyof StaffPayCalls, unknown> = {};
