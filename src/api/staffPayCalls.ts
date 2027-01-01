/**
 * Parity (staff, pay): the HR calls this part of Staff adds, spread into the app's one client by
 * `staffParityCalls.ts`. Types copied from the Java DTOs sit in this file, each with the DTO it
 * mirrors named above it. Pure: no Expo or React Native import.
 *
 * Who may call what (checked in the services, `inventory-api/core/hr`):
 * adjustments, reopen and payslip email need RUN_PAYROLL; the unmarked list RUN_PAYROLL or
 * RECORD_PAYMENTS; the salary register VIEW_SALARIES; advances MANAGE_ADVANCES; notices
 * SEND_NOTICES. Payroll and advances also need the SALARY plan feature.
 */
import type {
  Advance,
  HrSettings,
  Notice,
  NoticesPage,
  PayrollLine,
  PayrollRun,
} from './contracts';
import type { StaffFile, StaffIo } from './staffIo';

const enc = encodeURIComponent;

/** (`ManualItemKind`) A bonus adds to the pay, an other deduction takes from it. */
export type ManualItemKind = 'BONUS' | 'OTHER_DEDUCTION';

/** (`PayrollLine.ManualItem`) One bonus or deduction added by hand; kept across recalculation. */
export interface ManualItem {
  kind: ManualItemKind;
  note: string | null;
  amount: number;
}

/**
 * (`PayrollLineResponse`) The fields of a salary line the wave 5 `PayrollLine` left out. The
 * server sends them on every line of `GET /hr/payroll-runs/{runId}`.
 */
export interface PayLineDetail extends PayrollLine {
  overtimeMinutes?: number | null;
  manualItems?: ManualItem[] | null;
  /** This month's advance cut set by hand; null = the server's automatic amount. */
  advanceOverride?: number | null;
  advanceRecoveries?: { advanceId: string; amount: number }[] | null;
  /** (`PayrollLine.Statutory`) The employer's shares are paid on top of the pay. */
  statutory?: {
    pfWages: number | null;
    pfEmployee: number | null;
    pfEmployerPension: number | null;
    pfEmployerFund: number | null;
    esiWages: number | null;
    esiEmployee: number | null;
    esiEmployer: number | null;
    professionalTax: number | null;
  } | null;
  netBeforeRounding?: number | null;
  /** Fixed by finalise. */
  frozen?: boolean;
  updatedAt?: string | null;
}

/** (`PayrollLine.EmployeeSnapshot`, `PayrollLine.DayCounts`) What the wave 5 type left out. */
export interface PayLineExtras {
  employeeSnapshot: {
    joinDate?: string | null;
    exitDate?: string | null;
    payType?: 'MONTHLY' | 'DAILY' | 'ANNUAL' | null;
    rateAmount?: number | null;
  } | null;
  dayCounts: {
    employedDays?: number | null;
    offDayWorked?: number | null;
    unmarked?: number | null;
    basisDays?: number | null;
  } | null;
}

/** (`PayrollRunResponse`) The fields of a salary month the wave 5 `PayrollRun` left out. */
export interface PayRunDetail extends PayrollRun {
  calculatedAt?: string | null;
  reopenHistory?: { at: string | null; byUserId: string | null; reason: string | null }[] | null;
}

/** (`HrSettingsResponse`) The salary calendar fields the wave 5 `HrSettings` left out. */
export interface PayCycleSettings extends HrSettings {
  lockReminderDays?: number | null;
  reviewDays?: number | null;
}

/**
 * (`SavePayrollAdjustmentsRequest`) Replaces ALL of the line's manual items and this month's
 * advance cut (`null` = automatic). ≤ 20 items, note ≤ 100, amounts > 0 with ≤ 2 decimals; the
 * override may be 0.
 */
export interface SavePayAdjustmentsRequest {
  manualItems: ManualItem[];
  advanceOverride: number | null;
}

/** (`UnmarkedDaysResponse`) Who still has days with nothing marked; finalise needs none. */
export interface UnmarkedDays {
  period: string;
  employees: {
    employeeId: string;
    code: string | null;
    name: string | null;
    /** `yyyy-MM-dd`, oldest first; never after today. */
    dates: string[];
  }[];
}

/** (`EmailPayslipsResponse`) Emails queued, and the people left out for having no address. */
export interface EmailPayslipsResult {
  queued: number;
  skippedNoEmail: {
    lineId: string;
    employeeId: string | null;
    code: string | null;
    name: string | null;
  }[];
}

/** (`AdvanceStatementResponse.Row`) */
export interface AdvanceStatementRow {
  /** `yyyy-MM-dd`; for RECOVERED the last day of the salary month. */
  date: string;
  kind: 'GIVEN' | 'RECOVERED';
  advanceId: string | null;
  /** `yyyy-MM` of the salary month for RECOVERED, null for GIVEN. */
  period: string | null;
  amount: number;
  /** Still owed after this row (the server's running balance). */
  balance: number;
  cancelled: boolean;
}

/** (`AdvanceStatementResponse`) Given and taken back, oldest first. */
export interface AdvanceStatement {
  employeeId: string;
  employeeCode: string | null;
  employeeName: string | null;
  rows: AdvanceStatementRow[];
  outstanding: number;
}

/** (`NoticeResponse`) The field of a notice the wave 5 `Notice` left out. */
export interface NoticeDetail extends Notice {
  withdrawnAt?: string | null;
}

export type SalaryRegisterFormat = 'xlsx' | 'pdf';

/** The most lines one payslip email call takes (`PayslipService.MAX_EMAIL_LINES`). */
export const MAX_EMAIL_LINES = 300;

export interface StaffPayCalls {
  /** `PUT /hr/payroll-runs/{runId}/lines/{lineId}/adjustments`: the recalculated line. Draft only. */
  savePayAdjustments(
    runId: string,
    lineId: string,
    body: SavePayAdjustmentsRequest,
  ): Promise<PayLineDetail>;
  /** `GET /hr/payroll-runs/{runId}/unmarked` */
  payrollUnmarked(runId: string): Promise<UnmarkedDays>;
  /** `POST /hr/payroll-runs/{runId}/reopen {reason}`: reason required, ≤ 500 characters. */
  reopenPayrollRun(runId: string, reason: string): Promise<PayRunDetail>;
  /** `GET /hr/payroll-runs/{runId}/register?format=`: the file to download (any run state). */
  salaryRegisterFile(runId: string, format: SalaryRegisterFormat): StaffFile;
  /** `POST /hr/payroll-runs/{runId}/payslips/email {lineIds}`: ≤ 300 lines, finalised only. */
  emailPayslips(runId: string, lineIds: string[]): Promise<EmailPayslipsResult>;
  /** `GET /hr/advances?employeeId=`: one person's advances (the server's filter). */
  advancesOf(employeeId: string): Promise<Advance[]>;
  /** `POST /hr/advances/{id}/cancel {reason}`: reason required, ≤ 500 characters. */
  cancelAdvance(id: string, reason: string): Promise<Advance>;
  /** `GET /hr/employees/{id}/advance-statement` */
  advanceStatement(employeeId: string): Promise<AdvanceStatement>;
  /** `GET /hr/notices?page=&size=50`: a later page of the sent notices. */
  noticesPage(page: number): Promise<NoticesPage>;
  /** `GET /hr/notices/{id}`: the notice with who it went to and who read it. */
  notice(id: string): Promise<NoticeDetail>;
  /** `POST /hr/notices/{id}/withdraw`: answers the notice as it stands when already withdrawn. */
  withdrawNotice(id: string): Promise<NoticeDetail>;
}

const FILE_ACCEPT: Record<SalaryRegisterFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function staffPayCalls(io: StaffIo): StaffPayCalls {
  return {
    savePayAdjustments: (runId, lineId, body) =>
      io.call<PayLineDetail>(
        'PUT',
        `/hr/payroll-runs/${enc(runId)}/lines/${enc(lineId)}/adjustments`,
        body,
      ),
    async payrollUnmarked(runId) {
      const answer = await io.call<UnmarkedDays>('GET', `/hr/payroll-runs/${enc(runId)}/unmarked`);
      return { period: answer?.period ?? '', employees: answer?.employees ?? [] };
    },
    reopenPayrollRun: (runId, reason) =>
      io.call<PayRunDetail>('POST', `/hr/payroll-runs/${enc(runId)}/reopen`, { reason }),
    salaryRegisterFile: (runId, format) =>
      io.download(`/hr/payroll-runs/${enc(runId)}/register?format=${format}`, FILE_ACCEPT[format]),
    async emailPayslips(runId, lineIds) {
      const answer = await io.call<EmailPayslipsResult>(
        'POST',
        `/hr/payroll-runs/${enc(runId)}/payslips/email`,
        { lineIds },
      );
      return { queued: answer?.queued ?? 0, skippedNoEmail: answer?.skippedNoEmail ?? [] };
    },
    async advancesOf(employeeId) {
      return (await io.call<Advance[]>('GET', `/hr/advances?employeeId=${enc(employeeId)}`)) ?? [];
    },
    cancelAdvance: (id, reason) =>
      io.call<Advance>('POST', `/hr/advances/${enc(id)}/cancel`, { reason }),
    async advanceStatement(employeeId) {
      const answer = await io.call<AdvanceStatement>(
        'GET',
        `/hr/employees/${enc(employeeId)}/advance-statement`,
      );
      return { ...answer, rows: answer?.rows ?? [] };
    },
    noticesPage: (page) => io.call<NoticesPage>('GET', `/hr/notices?page=${page}&size=50`),
    notice: (id) => io.call<NoticeDetail>('GET', `/hr/notices/${enc(id)}`),
    withdrawNotice: (id) => io.call<NoticeDetail>('POST', `/hr/notices/${enc(id)}/withdraw`, {}),
  };
}
