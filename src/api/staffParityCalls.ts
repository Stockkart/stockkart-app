/**
 * Parity (staff): the HR calls added after wave 5, one file per part of Staff so each part stays
 * one block. `shopClient.ts` spreads {@link staffParityCalls} into its client and `ShopClient`
 * extends {@link StaffParityCalls}.
 */
import { staffAttendanceCalls, type StaffAttendanceCalls } from './staffAttendanceCalls';
import { staffPeopleCalls, type StaffPeopleCalls } from './staffPeopleCalls';
import { staffPayCalls, type StaffPayCalls } from './staffPayCalls';
import { staffSettingsCalls, type StaffSettingsCalls } from './staffSettingsCalls';
import type { StaffIo } from './staffIo';

export interface StaffParityCalls
  extends StaffAttendanceCalls,
    StaffPeopleCalls,
    StaffPayCalls,
    StaffSettingsCalls {}

export function staffParityCalls(io: StaffIo): StaffParityCalls {
  return {
    ...staffAttendanceCalls(io),
    ...staffPeopleCalls(io),
    ...staffPayCalls(io),
    ...staffSettingsCalls(io),
  };
}
