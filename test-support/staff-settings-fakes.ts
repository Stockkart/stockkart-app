/**
 * Parity (staff, settings): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { StaffSettingsCalls } from '../src/api/staffSettingsCalls';

export const STAFF_SETTINGS_FAKES: Record<keyof StaffSettingsCalls, unknown> = {};
