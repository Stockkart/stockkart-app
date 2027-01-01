/**
 * Parity (staff, people): the HR calls this part of Staff adds, spread into the app's one client by
 * `staffParityCalls.ts`. Types copied from the Java DTOs sit in this file, each with the DTO it
 * mirrors named above it. Pure: no Expo or React Native import.
 *
 * Every path is in `EmployeeController`, `ProfileChangeController`, `AdvanceController` or
 * `HrSettingsController` of inventory-api and answers 403 (never 401) to a login without the
 * permission named on the method.
 */
import type {
  Advance,
  Employee,
  EmployeesPage,
  EmployeeStatus,
  PayType,
  ProfileChange,
} from './contracts';
import type { StaffIo } from './staffIo';

/** (`SalaryStructure`) Basic as a share of the month's pay, HRA as a share of Basic, fixed allowances. */
export interface SalaryStructure {
  /** The shop's structure only: salaries are split at all. */
  enabled?: boolean | null;
  basicPercent: number;
  hraPercent: number | null;
  allowances: { name: string; amount: number }[] | null;
}

/** (`EmployeeResponse.SalaryRevisionResponse`) Pay from a month (`YYYY-MM`) on. */
export interface SalaryRevision {
  effectiveFrom: string;
  payType: PayType | null;
  amount: number | null;
  /** This person's own split; null = the shop's. */
  structure: SalaryStructure | null;
}

/** (`EmployeeResponse.ShiftChangeEntry`) One entry of the shift history, oldest first. */
export interface ShiftChangeEntry {
  from: string;
  /** null = the shop's hours. */
  shiftId: string | null;
  /** The shift's name now; null for the shop's hours or a shift deleted since. */
  shiftName: string | null;
  at: string | null;
}

/** (`EmployeeResponse`) The detail read with the two lists `contracts.ts` leaves out. */
export interface EmployeeFull extends Employee {
  /** null when pay is hidden from this login. */
  salaryRevisions: SalaryRevision[] | null;
  shiftChanges: ShiftChangeEntry[] | null;
}

/** (`AddSalaryRevisionRequest`) The same month again replaces that month's entry. */
export interface AddSalaryRevisionRequest {
  effectiveFrom: string;
  payType: PayType;
  amount: number;
  /** null = the shop's split (an own split of an earlier month is not carried over). */
  structure: SalaryStructure | null;
}

/** (`ShiftChangeRequest`) 1 to 200 people; `shiftId` null = the shop's hours. */
export interface ShiftChangeRequest {
  employeeIds: string[];
  shiftId: string | null;
  from: string;
}

/** (`ShiftChangeResponse`) */
export interface ShiftChangeResult {
  changed: number;
  /** People who have left, left as they are. */
  skipped: number;
  ownHoursCleared: number;
}

/** (`LinkableLoginResponse`) Email and phone only for a login that may see salaries. */
export interface LinkableLogin {
  userId: string;
  name: string | null;
  role: string | null;
  /** The person already linked to this login; null = free. */
  linkedEmployeeId: string | null;
  email: string | null;
  phone: string | null;
}

/** (`PairingStateResponse`) */
export interface PairingState {
  state: 'NOT_PAIRED' | 'PAIRED';
  phoneModel: string | null;
  os: string | null;
  pairedAt: string | null;
  lastPunchAt: string | null;
  pairedBy: string | null;
  /** A code made earlier that is still inside its 15 minutes. */
  pendingCode: { expiresAt: string } | null;
}

/** (`PairingCodeResponse`) The code exists only in this answer. */
export interface PairingCode {
  code: string;
  /** `https://stockkart.in/attendance/pair#<CODE>`: what the QR shows. */
  qrPayload: string;
  expiresAt: string;
}

/** (`HrSettingsResponse.ShiftDto`) */
export interface ShopShift {
  id: string;
  name: string | null;
  workStart: string | null;
  workEnd: string | null;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  activeEmployees: number;
}

/** (`HrSettingsResponse`) Only what the people screens read: hours, break, shifts, the split. */
export interface PeopleSettings {
  workStart: string | null;
  workEnd: string | null;
  breakStart: string | null;
  breakMinutes: number | null;
  breakBufferMinutes: number | null;
  salaryStructure: SalaryStructure | null;
  statutory: {
    pfEnabled: boolean | null;
    esiEnabled: boolean | null;
    ptEnabled: boolean | null;
  } | null;
  shifts: ShopShift[] | null;
}

/** Query of `GET /hr/employees` with the two filters the wave 5 call leaves out. */
export interface PeopleListParams {
  q?: string;
  status?: EmployeeStatus | null;
  designation?: string | null;
  /** true = only people with a paired phone, false = only those without. */
  paired?: boolean | null;
  page?: number;
  size?: number;
}

export type ProfileChangeStatus = ProfileChange['status'];

export interface StaffPeopleCalls {
  /** VIEW_EMPLOYEES. Name order; rows are masked. */
  peopleList(params: PeopleListParams): Promise<EmployeesPage>;
  /** VIEW_EMPLOYEES. Designations in use, sorted. */
  employeeDesignations(): Promise<string[]>;
  /** VIEW_EMPLOYEES. The detail with pay changes (VIEW_SALARIES) and the shift history. */
  employeeFull(id: string): Promise<EmployeeFull>;
  /** ADD_EDIT_EMPLOYEES + VIEW_SALARIES. 409 when the month's salary is finalised. */
  addSalaryRevision(id: string, body: AddSalaryRevisionRequest): Promise<EmployeeFull>;
  /** ADD_EDIT_EMPLOYEES. Clears the people's own hours and break. */
  changeShifts(body: ShiftChangeRequest): Promise<ShiftChangeResult>;
  /** ADD_EDIT_EMPLOYEES. */
  linkableLogins(): Promise<LinkableLogin[]>;
  /** ADD_EDIT_EMPLOYEES. */
  pairingState(employeeId: string): Promise<PairingState>;
  /** ADD_EDIT_EMPLOYEES. A new code cancels the one before; refused for someone who has left. */
  createPairingCode(employeeId: string): Promise<PairingCode>;
  /** ADD_EDIT_EMPLOYEES. Safe to repeat: with no phone paired nothing changes. */
  unpairPhone(employeeId: string): Promise<PairingState>;
  /** Any HR permission. */
  peopleSettings(): Promise<PeopleSettings>;
  /** ADD_EDIT_EMPLOYEES. Newest first, at most 100, the whole shop's. */
  profileChangesOf(status: ProfileChangeStatus): Promise<ProfileChange[]>;
  /** MANAGE_ADVANCES (plan: SALARY). One person's advances. */
  employeeAdvances(employeeId: string): Promise<Advance[]>;
}

const enc = encodeURIComponent;

export function staffPeopleCalls(io: StaffIo): StaffPeopleCalls {
  return {
    peopleList({ q, status, designation, paired, page = 0, size = 50 }) {
      const params = [`page=${page}`, `size=${size}`];
      if (status) params.push(`status=${status}`);
      const text = (q ?? '').trim().slice(0, 100);
      if (text) params.push(`q=${enc(text)}`);
      if (designation) params.push(`designation=${enc(designation)}`);
      if (paired != null) params.push(`paired=${paired ? 'true' : 'false'}`);
      return io.call<EmployeesPage>('GET', `/hr/employees?${params.join('&')}`);
    },
    async employeeDesignations() {
      return (await io.call<string[]>('GET', '/hr/employees/designations')) ?? [];
    },
    employeeFull: (id) => io.call<EmployeeFull>('GET', `/hr/employees/${enc(id)}`),
    addSalaryRevision: (id, body) =>
      io.call<EmployeeFull>('POST', `/hr/employees/${enc(id)}/salary-revisions`, body),
    changeShifts: (body) => io.call<ShiftChangeResult>('POST', '/hr/employees/shift-changes', body),
    async linkableLogins() {
      return (await io.call<LinkableLogin[]>('GET', '/hr/linkable-logins')) ?? [];
    },
    pairingState: (employeeId) =>
      io.call<PairingState>('GET', `/hr/employees/${enc(employeeId)}/pairing`),
    createPairingCode: (employeeId) =>
      io.call<PairingCode>('POST', `/hr/employees/${enc(employeeId)}/pairing-codes`, {}),
    unpairPhone: (employeeId) =>
      io.call<PairingState>('POST', `/hr/employees/${enc(employeeId)}/pairing/unpair`, {}),
    peopleSettings: () => io.call<PeopleSettings>('GET', '/hr/settings'),
    async profileChangesOf(status) {
      return (await io.call<ProfileChange[]>('GET', `/hr/profile-changes?status=${status}`)) ?? [];
    },
    async employeeAdvances(employeeId) {
      return (await io.call<Advance[]>('GET', `/hr/advances?employeeId=${enc(employeeId)}`)) ?? [];
    },
  };
}
