/**
 * Parity (staff, attendance): the HR calls this part of Staff adds, spread into the app's one client by
 * `staffParityCalls.ts`. Types copied from the Java DTOs sit in this file, each with the DTO it
 * mirrors named above it. Pure: no Expo or React Native import.
 */
import type { StaffIo } from './staffIo';

// eslint-disable-next-line @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type
export interface StaffAttendanceCalls {}

export function staffAttendanceCalls(_io: StaffIo): StaffAttendanceCalls {
  return {};
}
