/**
 * Parity (staff, people): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type {
  EmployeeFull,
  PairingState,
  PeopleSettings,
  StaffPeopleCalls,
} from '../src/api/staffPeopleCalls';
import { STORED } from './staff';

const never = () => new Promise<never>(() => undefined);

export const NOT_PAIRED: PairingState = {
  state: 'NOT_PAIRED',
  phoneModel: null,
  os: null,
  pairedAt: null,
  lastPunchAt: null,
  pairedBy: null,
  pendingCode: null,
};

export const NO_PEOPLE_SETTINGS: PeopleSettings = {
  workStart: '09:00',
  workEnd: '21:00',
  breakStart: null,
  breakMinutes: null,
  breakBufferMinutes: null,
  salaryStructure: null,
  statutory: null,
  shifts: [],
};

/** `STORED` as the detail read sends it: with the pay changes and the shift history. */
export const FULL: EmployeeFull = {
  ...STORED,
  salaryRevisions: [
    { effectiveFrom: '2025-04', payType: 'MONTHLY', amount: 12000, structure: null },
    {
      effectiveFrom: '2026-04',
      payType: 'MONTHLY',
      amount: 15000,
      structure: {
        basicPercent: 40,
        hraPercent: 50,
        allowances: [{ name: 'Conveyance', amount: 1600 }],
      },
    },
  ],
  shiftChanges: [
    { from: '2025-04-01', shiftId: 's1', shiftName: 'Morning', at: '2025-04-01T04:00:00Z' },
    { from: '2026-01-10', shiftId: null, shiftName: null, at: '2026-01-10T04:00:00Z' },
  ],
};

/** Shop hours 9 to 9 with a lunch break and two shifts. */
export const PEOPLE_SETTINGS: PeopleSettings = {
  workStart: '09:00',
  workEnd: '21:00',
  breakStart: '13:00',
  breakMinutes: 30,
  breakBufferMinutes: 5,
  salaryStructure: { enabled: true, basicPercent: 50, hraPercent: 0, allowances: [] },
  statutory: { pfEnabled: true, esiEnabled: false, ptEnabled: false },
  shifts: [
    {
      id: 's1',
      name: 'Morning',
      workStart: '07:00',
      workEnd: '15:00',
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
      activeEmployees: 3,
    },
    {
      id: 's2',
      name: 'Night',
      workStart: '22:00',
      workEnd: '06:00',
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
      activeEmployees: 1,
    },
  ],
};

export const STAFF_PEOPLE_FAKES: Record<keyof StaffPeopleCalls, unknown> = {
  peopleList: async () => ({
    items: [],
    page: { page: 0, size: 50, totalItems: 0, totalPages: 0 },
  }),
  employeeDesignations: async () => [],
  employeeFull: never,
  addSalaryRevision: never,
  changeShifts: never,
  linkableLogins: async () => [],
  pairingState: async () => NOT_PAIRED,
  createPairingCode: never,
  unpairPhone: never,
  peopleSettings: async () => NO_PEOPLE_SETTINGS,
  profileChangesOf: async () => [],
  employeeAdvances: async () => [],
};
