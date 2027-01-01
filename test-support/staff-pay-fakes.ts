/**
 * Parity (staff, pay): this part's calls on the fake client (`screen-harness.tsx`). Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { StaffPayCalls } from '../src/api/staffPayCalls';

const never = () => new Promise<never>(() => undefined);

export const STAFF_PAY_FAKES: Record<keyof StaffPayCalls, unknown> = {
  savePayAdjustments: never,
  payrollUnmarked: async () => ({ period: '', employees: [] }),
  reopenPayrollRun: never,
  salaryRegisterFile: (runId: string, format: string) => ({
    url: `https://api.test/hr/payroll-runs/${runId}/register?format=${format}`,
    headers: {},
  }),
  emailPayslips: never,
  advancesOf: async () => [],
  cancelAdvance: never,
  advanceStatement: async () => ({
    employeeId: '',
    employeeCode: null,
    employeeName: null,
    rows: [],
    outstanding: 0,
  }),
  noticesPage: async () => ({ items: [], page: 0, size: 50, totalItems: 0 }),
  notice: never,
  withdrawNotice: never,
};
