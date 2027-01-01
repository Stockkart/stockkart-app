/**
 * Parity (staff, pay): the screens this part adds or changes, rendered through the harness with
 * their main actions: bonuses, deductions and the advance cut on a draft line, the order of
 * months, reopening, days not marked, the salary register and its files, payslips by email,
 * advances (chips, statement, cancel) and notices (older pages, who read it, withdraw).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Advance, Notice, PayrollLine, ShopAccess } from '../../../api/contracts';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { LINE, OWNER_HR, RUN, STORED } from '../../../../test-support/staff';
import { StaffAdvancesScreen } from '../StaffAdvancesScreen';
import { StaffNoticesScreen } from '../StaffNoticesScreen';
import { StaffSalariesScreen } from '../StaffSalariesScreen';
import { StaffSalaryLineScreen } from '../StaffSalaryLineScreen';
import { StaffSalaryMonthScreen } from '../StaffSalaryMonthScreen';
import { StaffAdvanceStatementScreen } from './StaffAdvanceStatementScreen';
import { StaffEmailPayslipsScreen } from './StaffEmailPayslipsScreen';
import { StaffNoticeScreen } from './StaffNoticeScreen';
import { StaffSalaryRegisterScreen } from './StaffSalaryRegisterScreen';
import { StaffSalaryUnmarkedScreen } from './StaffSalaryUnmarkedScreen';

const owner = (overrides: Parameters<typeof fakeClient>[0] = {}) =>
  fakeClient({ shopAccess: async () => OWNER_HR, ...overrides });

/** Someone who only records payments: sees salaries, changes nothing about the month. */
const PAYER: ShopAccess = {
  ...OWNER_HR,
  role: 'ADMIN',
  owner: false,
  hr: { permissions: ['RECORD_PAYMENTS', 'VIEW_SALARIES', 'VIEW_EMPLOYEES'], employeeId: null },
};

const DRAFT = { ...RUN, status: 'DRAFT' as const, finalisedAt: null };

/** A draft line as the server sends it: one bonus by hand, an advance being taken back. */
const DRAFT_LINE = {
  ...LINE,
  manualItems: [{ kind: 'BONUS', note: 'Diwali bonus', amount: 500 }],
  advanceOverride: null,
  advanceRecoveries: [{ advanceId: 'ad1', amount: 1000 }],
} as PayrollLine;

const PAID_LINE: PayrollLine = {
  ...LINE,
  paymentStatus: 'PAID',
  paidAt: '2026-12-09',
  paymentMethod: 'UPI',
  paymentReference: 'UTR123',
};

const ASHA: PayrollLine = {
  ...LINE,
  id: 'l2',
  employeeId: 'e2',
  employeeSnapshot: { name: 'Asha Devi', code: 'EMP-005', designation: 'Helper' },
};

describe('Salary line, draft month', () => {
  it('adds a bonus: a bad amount is said under the field, then the whole list goes up once', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    const client = owner({
      payrollRun: async () => ({ ...DRAFT, lines: [DRAFT_LINE] }),
      savePayAdjustments: async () => ({ ...DRAFT_LINE, net: 14750 }),
    });
    renderScreen(<StaffSalaryLineScreen />, { client });
    expect((await screen.findByTestId('line-item-0')).textContent).toContain('Diwali bonus');
    expect(screen.getByTestId('line-item-0-amount').textContent).toBe('+ ₹\u00a0500.00');
    expect(screen.getByTestId('line-cut').textContent).toContain('This month, automatic');
    expect(screen.queryByTestId('line-pay')).toBeNull();

    fireEvent.click(screen.getByTestId('line-add-item'));
    const save = await screen.findByTestId('line-item-sheet-save');
    expect(save.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(save);
    expect(screen.getByTestId('line-item-sheet-amount-error').textContent).toBe('Write the amount');
    expect(client.savePayAdjustments).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('line-item-sheet-kind-OTHER_DEDUCTION'));
    fireEvent.change(screen.getByTestId('line-item-sheet-amount-input'), {
      target: { value: '250' },
    });
    expect(screen.queryByTestId('line-item-sheet-amount-error')).toBeNull();
    fireEvent.change(screen.getByTestId('line-item-sheet-note-input'), {
      target: { value: 'Broken glass' },
    });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(client.savePayAdjustments).toHaveBeenCalledTimes(1));
    expect(client.savePayAdjustments).toHaveBeenCalledWith('r1', 'l1', {
      manualItems: [
        { kind: 'BONUS', note: 'Diwali bonus', amount: 500 },
        { kind: 'OTHER_DEDUCTION', note: 'Broken glass', amount: 250 },
      ],
      advanceOverride: null,
    });
    // The net shown is the one the server answered with.
    expect((await screen.findByTestId('line-done')).textContent).toBe(
      'Saved. Net pay is now ₹\u00a014,750.00.',
    );
  });

  it('removes an item after asking; the server refusal shows word for word', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    const client = owner({
      payrollRun: async () => ({ ...DRAFT, lines: [DRAFT_LINE] }),
      savePayAdjustments: async () => {
        throw new ServerRefusal(409, 'Someone else changed this payroll at the same time');
      },
    });
    renderScreen(<StaffSalaryLineScreen />, { client });
    fireEvent.click(await screen.findByTestId('line-item-0'));
    expect((screen.getByTestId('line-item-sheet-amount-input') as HTMLInputElement).value).toBe(
      '500',
    );
    fireEvent.click(screen.getByTestId('line-item-sheet-remove'));
    expect(client.savePayAdjustments).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('line-remove-sheet-confirm'));
    await waitFor(() =>
      expect(client.savePayAdjustments).toHaveBeenCalledWith('r1', 'l1', {
        manualItems: [],
        advanceOverride: null,
      }),
    );
    expect((await screen.findByTestId('line-action-error')).textContent).toContain(
      'Someone else changed this payroll at the same time',
    );
  });

  it("sets this month's advance cut by hand (0 allowed) and keeps the refusal in the sheet", async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    let refuse = true;
    const client = owner({
      payrollRun: async () => ({ ...DRAFT, lines: [DRAFT_LINE] }),
      savePayAdjustments: async () => {
        if (refuse) {
          refuse = false;
          throw new ServerRefusal(
            400,
            "The deductions are more than this employee's pay for the month",
          );
        }
        return { ...DRAFT_LINE, net: 15500 };
      },
    });
    renderScreen(<StaffSalaryLineScreen />, { client });
    fireEvent.click(await screen.findByTestId('line-cut'));
    expect((await screen.findByTestId('line-cut-sheet-now')).textContent).toContain(
      '₹\u00a01,000.00',
    );
    fireEvent.click(screen.getByTestId('line-cut-sheet-mode-SET'));
    fireEvent.change(screen.getByTestId('line-cut-sheet-amount-input'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('line-cut-sheet-save'));
    expect(screen.getByTestId('line-cut-sheet-amount-error').textContent).toBe('Write the amount');
    fireEvent.change(screen.getByTestId('line-cut-sheet-amount-input'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('line-cut-sheet-save'));
    expect((await screen.findByTestId('line-cut-sheet-error')).textContent).toContain(
      "The deductions are more than this employee's pay for the month",
    );
    fireEvent.click(screen.getByTestId('line-cut-sheet-save'));
    await waitFor(() => expect(client.savePayAdjustments).toHaveBeenCalledTimes(2));
    expect(client.savePayAdjustments).toHaveBeenLastCalledWith('r1', 'l1', {
      manualItems: [{ kind: 'BONUS', note: 'Diwali bonus', amount: 500 }],
      advanceOverride: 0,
    });
    expect(await screen.findByTestId('line-done')).toBeTruthy();
  });

  it('someone who only records payments sees the draft and cannot change it', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    renderScreen(<StaffSalaryLineScreen />, {
      client: fakeClient({
        shopAccess: async () => PAYER,
        payrollRun: async () => ({ ...DRAFT, lines: [DRAFT_LINE] }),
      }),
    });
    expect(await screen.findByTestId('line-net-value')).toBeTruthy();
    expect(screen.queryByTestId('line-changes')).toBeNull();
    expect(screen.queryByTestId('line-add-item')).toBeNull();
  });
});

describe('Salary line, finalised month', () => {
  it('a paid line shows how it was paid; its payslip is emailed, or the missing address is said', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    let queued = 0;
    const client = owner({
      payrollRun: async () => ({ ...RUN, lines: [PAID_LINE] }),
      emailPayslips: async () => ({
        queued,
        skippedNoEmail: queued
          ? []
          : [{ lineId: 'l1', employeeId: 'e1', code: 'EMP-004', name: 'Ravi Kumar' }],
      }),
    });
    renderScreen(<StaffSalaryLineScreen />, { client });
    const paid = await screen.findByTestId('line-paid');
    expect(paid.textContent).toContain('9\u00a0Dec\u00a02026');
    expect(paid.textContent).toContain('UPI');
    expect(paid.textContent).toContain('UTR123');
    expect(screen.queryByTestId('line-changes')).toBeNull();

    fireEvent.click(screen.getByTestId('line-email'));
    fireEvent.click(await screen.findByTestId('line-email-sheet-confirm'));
    expect((await screen.findByTestId('line-warn')).textContent).toBe(
      'Ravi Kumar has no email address, so nothing was sent. Add one on the person.',
    );
    expect(client.emailPayslips).toHaveBeenCalledWith('r1', ['l1']);

    queued = 1;
    fireEvent.click(screen.getByTestId('line-email'));
    fireEvent.click(await screen.findByTestId('line-email-sheet-confirm'));
    expect((await screen.findByTestId('line-done')).textContent).toContain(
      'The payslip is being emailed',
    );
    expect(screen.queryByTestId('line-warn')).toBeNull();
  });

  it('opens the attendance of the month the salary ends in', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    renderScreen(<StaffSalaryLineScreen />, {
      client: owner({ payrollRun: async () => RUN }),
    });
    fireEvent.click(await screen.findByTestId('line-attendance'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonMonth', {
      employeeId: 'e1',
      month: '2026-11',
    });
  });
});

describe('Salary month', () => {
  it('Finalise first asks who has unmarked days and opens them instead of the confirm sheet', async () => {
    route.params = { runId: 'r1' };
    const client = owner({
      payrollRun: async () => DRAFT,
      payrollUnmarked: async () => ({
        period: '2026-11',
        employees: [{ employeeId: 'e1', code: 'EMP-004', name: 'Ravi', dates: ['2026-11-03'] }],
      }),
    });
    renderScreen(<StaffSalaryMonthScreen />, { client });
    fireEvent.click(await screen.findByTestId('month-finalise'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryUnmarked', { runId: 'r1' }),
    );
    expect(screen.queryByTestId('month-finalise-sheet-confirm')).toBeNull();
    expect(client.finalisePayrollRun).not.toHaveBeenCalled();
  });

  it('a 422 from finalise keeps its words and offers the days not marked', async () => {
    route.params = { runId: 'r1' };
    const client = owner({
      payrollRun: async () => DRAFT,
      finalisePayrollRun: async () => {
        throw new ServerRefusal(
          422,
          '1 employee(s) have unmarked days in this month. Mark them first',
        );
      },
    });
    renderScreen(<StaffSalaryMonthScreen />, { client });
    fireEvent.click(await screen.findByTestId('month-finalise'));
    fireEvent.click(await screen.findByTestId('month-finalise-sheet-confirm'));
    expect((await screen.findByTestId('month-finalise-sheet-error')).textContent).toContain(
      '1 employee(s) have unmarked days in this month. Mark them first',
    );
    fireEvent.click(screen.getByTestId('month-finalise-sheet-unmarked'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryUnmarked', { runId: 'r1' });
  });

  it('a draft behind an earlier draft says which month comes first and has no Finalise', async () => {
    route.params = { runId: 'r2' };
    const december = { ...DRAFT, id: 'r2', period: '2026-12', toDate: '2026-12-31' };
    renderScreen(<StaffSalaryMonthScreen />, {
      client: owner({
        payrollRun: async () => december,
        payrollRuns: async () => [
          { ...december, lines: null },
          { ...DRAFT, lines: null },
        ],
      }),
    });
    expect((await screen.findByTestId('month-order')).textContent).toBe(
      'Finalise Nov\u00a02026 first. Months are finalised oldest first.',
    );
    expect(screen.queryByTestId('month-finalise')).toBeNull();
    expect(screen.getByTestId('month-recalculate')).toBeTruthy();
  });

  it('reopens a finalised month with a reason; the refusal stays in the sheet', async () => {
    route.params = { runId: 'r1' };
    let refuse = true;
    const client = owner({
      payrollRun: async () => RUN,
      reopenPayrollRun: async () => {
        if (refuse) {
          refuse = false;
          throw new ServerRefusal(409, 'Someone else is reopening this payroll run');
        }
        return DRAFT;
      },
    });
    renderScreen(<StaffSalaryMonthScreen />, { client });
    expect((await screen.findByTestId('month-state')).textContent).toContain('0 of 1 paid');
    expect(screen.queryByTestId('month-finalise')).toBeNull();
    fireEvent.click(screen.getByTestId('month-reopen'));
    const confirm = await screen.findByTestId('month-reopen-sheet-confirm');
    fireEvent.click(confirm);
    expect(screen.getByTestId('month-reopen-sheet-reason-error').textContent).toBe(
      'Write why you are reopening this month',
    );
    expect(client.reopenPayrollRun).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('month-reopen-sheet-reason-input'), {
      target: { value: ' Wrong attendance for Ravi ' },
    });
    expect(screen.queryByTestId('month-reopen-sheet-reason-error')).toBeNull();
    fireEvent.click(confirm);
    expect((await screen.findByTestId('month-reopen-sheet-error')).textContent).toContain(
      'Someone else is reopening this payroll run',
    );
    fireEvent.click(confirm);
    await waitFor(() => expect(client.reopenPayrollRun).toHaveBeenCalledTimes(2));
    expect(client.reopenPayrollRun).toHaveBeenLastCalledWith('r1', 'Wrong attendance for Ravi');
    expect((await screen.findByTestId('month-done')).textContent).toBe(
      'Month reopened. It is a draft again.',
    );
  });

  it('a month with a salary paid cannot be reopened: the row says why and opens nothing', async () => {
    route.params = { runId: 'r1' };
    renderScreen(<StaffSalaryMonthScreen />, {
      client: owner({ payrollRun: async () => ({ ...RUN, lines: [PAID_LINE] }) }),
    });
    const row = await screen.findByTestId('month-reopen');
    expect(row.textContent).toContain(
      'Some salaries of this month are paid. Undo those payments first.',
    );
    fireEvent.click(row);
    expect(screen.queryByTestId('month-reopen-sheet-confirm')).toBeNull();
    fireEvent.click(screen.getByTestId('month-register'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryRegister', { runId: 'r1' });
    fireEvent.click(screen.getByTestId('month-email'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffEmailPayslips', { runId: 'r1' });
  });

  it('someone who only records payments is told so and gets the register only', async () => {
    route.params = { runId: 'r1' };
    renderScreen(<StaffSalaryMonthScreen />, {
      client: fakeClient({ shopAccess: async () => PAYER, payrollRun: async () => RUN }),
    });
    expect(await screen.findByTestId('month-read-only')).toBeTruthy();
    expect(screen.getByTestId('month-register')).toBeTruthy();
    expect(screen.queryByTestId('month-email')).toBeNull();
    expect(screen.queryByTestId('month-reopen')).toBeNull();
  });

  it('a month being finalised says so and offers to check again', async () => {
    route.params = { runId: 'r1' };
    const client = owner({ payrollRun: async () => ({ ...RUN, status: 'FINALISING' }) });
    renderScreen(<StaffSalaryMonthScreen />, { client });
    fireEvent.click(await screen.findByTestId('month-busy-action'));
    await waitFor(() => expect(client.payrollRun).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('month-more')).toBeNull();
  });
});

describe('Salaries', () => {
  it('a draft waiting behind another month says which one comes first', async () => {
    renderScreen(<StaffSalariesScreen />, {
      client: owner({
        payrollRuns: async () => [
          { ...DRAFT, id: 'r2', period: '2026-12', lines: null },
          { ...DRAFT, lines: null },
        ],
        hrSettings: async () => ({ currentSalaryPeriod: '2026-12' }),
      }),
    });
    expect((await screen.findByTestId('salaries-run-2026-12')).textContent).toContain(
      'Finalise Nov\u00a02026 first',
    );
    expect(screen.getByTestId('salaries-run-2026-11').textContent).not.toContain('first');
  });
});

describe('Days not marked', () => {
  const unmarked = {
    period: '2026-11',
    employees: [
      { employeeId: 'e1', code: 'EMP-004', name: 'Ravi', dates: ['2026-11-03', '2026-11-09'] },
      { employeeId: 'e2', code: 'EMP-005', name: 'Asha', dates: ['2026-11-03'] },
    ],
  };

  it('lists who and which days; a person opens their month', async () => {
    route.params = { runId: 'r1' };
    renderScreen(<StaffSalaryUnmarkedScreen />, {
      client: owner({ payrollUnmarked: async () => unmarked }),
    });
    const ravi = await screen.findByTestId('unmarked-person-e1');
    expect(ravi.textContent).toContain('2 days');
    expect(ravi.textContent).toContain('3\u00a0Nov, 9\u00a0Nov');
    expect(screen.getByTestId('unmarked-intro').textContent).toContain('Nov\u00a02026');
    fireEvent.click(ravi);
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonMonth', {
      employeeId: 'e1',
      month: '2026-11',
    });
  });

  it('marks all as Present after asking; a refusal for want of a reason is retried with one', async () => {
    route.params = { runId: 'r1' };
    let left = unmarked;
    const client = owner({
      payrollUnmarked: async () => left,
      markUnmarkedPresent: async (body: { reason?: string | null }) => {
        if (!body.reason)
          throw new ServerRefusal(
            400,
            'A reason is required when the employee uses the Attendance app',
          );
        left = { period: '2026-11', employees: [] };
        return { marked: 3 };
      },
    });
    renderScreen(<StaffSalaryUnmarkedScreen />, { client });
    fireEvent.click(await screen.findByTestId('unmarked-mark-all'));
    expect(client.markUnmarkedPresent).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('unmarked-sheet-confirm'));
    expect((await screen.findByTestId('unmarked-sheet-error')).textContent).toContain(
      'A reason is required when the employee uses the Attendance app',
    );
    expect(client.markUnmarkedPresent).toHaveBeenLastCalledWith({
      dates: ['2026-11-03', '2026-11-09'],
      employeeIds: ['e1', 'e2'],
      reason: null,
      reasonText: null,
    });
    fireEvent.click(screen.getByTestId('unmarked-sheet-reason'));
    fireEvent.click(await screen.findByTestId('unmarked-reason-chips-FORGOT_PHONE'));
    fireEvent.click(screen.getByTestId('unmarked-reason-done'));
    await waitFor(() =>
      expect(client.markUnmarkedPresent).toHaveBeenLastCalledWith({
        dates: ['2026-11-03', '2026-11-09'],
        employeeIds: ['e1', 'e2'],
        reason: 'FORGOT_PHONE',
        reasonText: null,
      }),
    );
    expect((await screen.findByTestId('unmarked-done')).textContent).toBe(
      '3 days marked as Present',
    );
    expect(await screen.findByTestId('unmarked-none')).toBeTruthy();
    fireEvent.click(screen.getByTestId('unmarked-back-to-month'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('without the right to mark attendance there is no button, only whom to ask', async () => {
    route.params = { runId: 'r1' };
    renderScreen(<StaffSalaryUnmarkedScreen />, {
      client: fakeClient({
        shopAccess: async () => PAYER,
        payrollUnmarked: async () => unmarked,
      }),
    });
    expect(await screen.findByTestId('unmarked-ask')).toBeTruthy();
    expect(screen.queryByTestId('unmarked-mark-all')).toBeNull();
    // No right to see attendance either: the person rows open nothing.
    fireEvent.click(screen.getByTestId('unmarked-person-e1'));
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});

describe('Salary register', () => {
  it("shows the server's totals and a row per person, and shares the server's Excel file", async () => {
    route.params = { runId: 'r1' };
    const client = owner({ payrollRun: async () => ({ ...RUN, lines: [PAID_LINE, ASHA] }) });
    const { services } = renderScreen(<StaffSalaryRegisterScreen />, { client });
    expect((await screen.findByTestId('register-totals-net')).textContent).toContain(
      '₹\u00a014,000.00',
    );
    expect(screen.getByTestId('register-month').textContent).toContain('1 of 2 paid');
    const ravi = screen.getByTestId('register-line-l1');
    expect(ravi.textContent).toContain('Paid days 30');
    expect(ravi.textContent).toContain('Reference UTR123');
    expect(screen.getByTestId('register-line-l1-amount-line').textContent).toBe(
      'Paid 9\u00a0Dec\u00a0· UPI',
    );
    fireEvent.click(screen.getByTestId('register-filter-UNPAID'));
    expect(screen.queryByTestId('register-line-l1')).toBeNull();
    fireEvent.click(screen.getByTestId('register-line-l2'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryLine', {
      runId: 'r1',
      lineId: 'l2',
    });

    fireEvent.click(screen.getByTestId('register-share'));
    fireEvent.click(await screen.findByTestId('register-file-sheet-option-xlsx'));
    await waitFor(() =>
      expect(services.invoices.shareFile).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('/register?format=xlsx') }),
        'salary-register-2026-11.xlsx',
        'xlsx',
      ),
    );
  });

  it('a file the server is busy with is said in one sentence', async () => {
    route.params = { runId: 'r1' };
    const { services } = renderScreen(<StaffSalaryRegisterScreen />, {
      client: owner({ payrollRun: async () => RUN }),
    });
    vi.mocked(services.invoices.shareFile).mockRejectedValueOnce(
      new Error('download failed, status: 503'),
    );
    fireEvent.click(await screen.findByTestId('register-share'));
    fireEvent.click(await screen.findByTestId('register-file-sheet-option-pdf'));
    expect((await screen.findByTestId('register-file-problem')).textContent).toBe(
      'Another file is being prepared. Try again in a minute.',
    );
  });
});

describe('Email payslips', () => {
  it('unticks who has no email, sends the ticked ones once and names who was left out', async () => {
    route.params = { runId: 'r1' };
    let finish: (value: unknown) => void = () => undefined;
    const client = owner({
      payrollRun: async () => ({ ...RUN, lines: [LINE, ASHA] }),
      employees: async () => ({
        items: [STORED, { ...STORED, id: 'e2', email: null }],
        page: { page: 0, size: 100, totalItems: 2, totalPages: 1 },
      }),
      emailPayslips: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    renderScreen(<StaffEmailPayslipsScreen />, { client });
    const asha = await screen.findByTestId('email-row-l2');
    expect(asha.textContent).toContain('No email address');
    expect(screen.queryByTestId('email-row-l2-tick')).toBeNull();
    expect(screen.getByTestId('email-row-l1-tick')).toBeTruthy();
    expect(screen.getByTestId('email-send').textContent).toContain('Send 1 payslip');

    fireEvent.click(screen.getByTestId('email-all'));
    expect(screen.getByTestId('email-send').textContent).toContain('Send 2 payslips');
    fireEvent.click(screen.getByTestId('email-send'));
    fireEvent.click(screen.getByTestId('email-send'));
    finish({
      queued: 1,
      skippedNoEmail: [{ lineId: 'l2', employeeId: 'e2', code: 'EMP-005', name: 'Asha Devi' }],
    });
    expect((await screen.findByTestId('email-result')).textContent).toContain(
      '1 payslip is being emailed',
    );
    expect(client.emailPayslips).toHaveBeenCalledTimes(1);
    expect(client.emailPayslips).toHaveBeenCalledWith('r1', ['l1', 'l2']);
    fireEvent.click(screen.getByTestId('email-skipped-l2'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPerson', { id: 'e2' });
    fireEvent.click(screen.getByTestId('email-done'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('with nobody ticked the button says so; a refusal shows word for word', async () => {
    route.params = { runId: 'r1' };
    const client = owner({
      payrollRun: async () => RUN,
      emailPayslips: async () => {
        throw new ServerRefusal(400, 'Payslip email is off');
      },
    });
    renderScreen(<StaffEmailPayslipsScreen />, { client });
    fireEvent.click(await screen.findByTestId('email-row-l1'));
    fireEvent.click(screen.getByTestId('email-send'));
    expect(screen.getByTestId('email-none-picked').textContent).toBe('Tick at least one person');
    expect(client.emailPayslips).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('email-row-l1'));
    expect(screen.queryByTestId('email-none-picked')).toBeNull();
    fireEvent.click(screen.getByTestId('email-send'));
    expect((await screen.findByTestId('email-send-error')).textContent).toContain(
      'Payslip email is off',
    );
  });

  it('a draft month says payslips come after finalising', async () => {
    route.params = { runId: 'r1' };
    renderScreen(<StaffEmailPayslipsScreen />, {
      client: owner({ payrollRun: async () => DRAFT }),
    });
    expect((await screen.findByTestId('email-not-ready')).textContent).toBe(
      'Payslips can be emailed once the month is finalised.',
    );
    expect(screen.queryByTestId('email-send')).toBeNull();
  });
});

const ADVANCE: Advance = {
  id: 'ad1',
  employeeId: 'e1',
  employeeCode: 'EMP-004',
  employeeName: 'Ravi',
  date: '2026-11-05',
  amount: 3000,
  monthlyDeduction: 1000,
  paidBy: 'CASH',
  note: 'School fees',
  status: 'ACTIVE',
  recovered: 0,
  outstanding: 3000,
  journalPosted: true,
  createdAt: null,
};

describe('Advances', () => {
  it('chips sort the advances; a row opens that person', async () => {
    renderScreen(<StaffAdvancesScreen />, {
      client: owner({
        advances: async () => [
          ADVANCE,
          { ...ADVANCE, id: 'ad2', employeeId: 'e2', status: 'CANCELLED', outstanding: 0 },
        ],
      }),
    });
    expect((await screen.findByTestId('advances-filter-OWED')).textContent).toBe('Owed 1');
    fireEvent.click(screen.getByTestId('advances-filter-CANCELLED'));
    expect(screen.queryByTestId('advance-ad1')).toBeNull();
    expect(screen.getByTestId('advance-ad2').textContent).toContain('Cancelled');
    fireEvent.click(screen.getByTestId('advances-filter-REPAID'));
    expect(screen.getByTestId('advances-none-here')).toBeTruthy();
    fireEvent.click(screen.getByTestId('advances-filter-ALL'));
    fireEvent.click(screen.getByTestId('advance-ad1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffAdvanceStatement', {
      employeeId: 'e1',
    });
  });

  it('the statement shows the server balance; an untouched advance is cancelled with a reason', async () => {
    route.params = { employeeId: 'e1' };
    const partly = {
      ...ADVANCE,
      id: 'ad0',
      date: '2026-09-01',
      recovered: 1000,
      outstanding: 2000,
    };
    let refuse = true;
    const client = owner({
      advancesOf: async () => [partly, ADVANCE],
      advanceStatement: async () => ({
        employeeId: 'e1',
        employeeCode: 'EMP-004',
        employeeName: 'Ravi',
        outstanding: 5000,
        rows: [
          {
            date: '2026-09-01',
            kind: 'GIVEN',
            advanceId: 'ad0',
            period: null,
            amount: 3000,
            balance: 3000,
            cancelled: false,
          },
          {
            date: '2026-10-31',
            kind: 'RECOVERED',
            advanceId: 'ad0',
            period: '2026-10',
            amount: 1000,
            balance: 2000,
            cancelled: false,
          },
        ],
      }),
      cancelAdvance: async () => {
        if (refuse) {
          refuse = false;
          throw new ServerRefusal(
            409,
            'Payroll is being finalised or reopened. Try again in a minute',
          );
        }
        return { ...ADVANCE, status: 'CANCELLED' };
      },
    });
    renderScreen(<StaffAdvanceStatementScreen />, { client });
    expect((await screen.findByTestId('statement-owed-value')).textContent).toBe('₹\u00a05,000.00');
    expect(client.advancesOf).toHaveBeenCalledWith('e1');
    const taken = screen.getByTestId('statement-row-1');
    expect(taken.textContent).toContain('Taken from Oct\u00a02026 salary');
    expect(screen.getByTestId('statement-row-1-amount').textContent).toBe('− ₹\u00a01,000.00');
    expect(screen.getByTestId('statement-row-1-amount-line').textContent).toBe(
      'Owed ₹\u00a02,000.00',
    );
    // Part of it was taken back: the server would refuse, so no button.
    expect(screen.queryByTestId('statement-cancel-ad0')).toBeNull();

    fireEvent.click(screen.getByTestId('statement-cancel-ad1'));
    const confirm = await screen.findByTestId('statement-cancel-sheet-confirm');
    fireEvent.click(confirm);
    expect(screen.getByTestId('statement-cancel-sheet-reason-error').textContent).toBe(
      'Write why you are cancelling this advance',
    );
    expect(client.cancelAdvance).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('statement-cancel-sheet-reason-input'), {
      target: { value: 'Given by mistake' },
    });
    fireEvent.click(confirm);
    expect((await screen.findByTestId('statement-cancel-sheet-error')).textContent).toContain(
      'Payroll is being finalised or reopened. Try again in a minute',
    );
    fireEvent.click(confirm);
    await waitFor(() => expect(client.cancelAdvance).toHaveBeenCalledTimes(2));
    expect(client.cancelAdvance).toHaveBeenLastCalledWith('ad1', 'Given by mistake');
    expect((await screen.findByTestId('statement-done')).textContent).toBe('Advance cancelled');
  });
});

const NOTICE: Notice = {
  id: 'n1',
  title: 'Shop closed',
  body: 'Closed on Sunday for stock count.',
  important: true,
  audience: 'EVERYONE',
  status: 'ACTIVE',
  sentByName: 'Rakesh',
  createdAt: '2026-12-30T10:00:00Z',
  recipientCount: 2,
  readCount: 1,
  recipients: null,
};

describe('Notices', () => {
  it('a row opens the notice; older notices are asked for a page at a time', async () => {
    const client = owner({
      notices: async () => ({ items: [NOTICE], page: 0, size: 50, totalItems: 2 }),
      noticesPage: async () => ({
        items: [{ ...NOTICE, id: 'n0', title: 'Diwali timings' }],
        page: 1,
        size: 50,
        totalItems: 2,
      }),
    });
    renderScreen(<StaffNoticesScreen />, { client });
    fireEvent.click(await screen.findByTestId('notices-older'));
    expect((await screen.findByTestId('notice-n0')).textContent).toContain('Diwali timings');
    expect(client.noticesPage).toHaveBeenCalledWith(1);
    expect(screen.queryByTestId('notices-older')).toBeNull();
    fireEvent.click(screen.getByTestId('notice-n1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffNotice', { id: 'n1' });
  });

  it('shows who has read it and who has not, and withdraws after asking', async () => {
    route.params = { id: 'n1' };
    let withdrawn = false;
    const client = owner({
      notice: async () => ({
        ...NOTICE,
        status: withdrawn ? 'WITHDRAWN' : 'ACTIVE',
        withdrawnAt: withdrawn ? '2026-12-31T05:00:00Z' : null,
        recipients: [
          { employeeId: 'e1', code: 'EMP-004', name: 'Ravi', designation: 'Cashier', read: true },
          { employeeId: 'e2', code: 'EMP-005', name: 'Asha', designation: null, read: false },
        ],
      }),
      withdrawNotice: async () => {
        withdrawn = true;
        return { ...NOTICE, status: 'WITHDRAWN' };
      },
    });
    renderScreen(<StaffNoticeScreen />, { client });
    expect((await screen.findByTestId('notice-body')).textContent).toBe(
      'Closed on Sunday for stock count.',
    );
    expect(screen.getByTestId('notice-sent').textContent).toContain('by Rakesh');
    expect(screen.getByTestId('notice-audience').textContent).toContain('1 of 2 read');
    expect(screen.getByTestId('notice-filter-NOT_YET').textContent).toBe('Not yet 1');
    expect(screen.getByTestId('notice-reader-e1').textContent).toContain('Read');
    fireEvent.click(screen.getByTestId('notice-filter-NOT_YET'));
    expect(screen.queryByTestId('notice-reader-e1')).toBeNull();
    expect(screen.getByTestId('notice-reader-e2').textContent).toContain('Not yet');

    fireEvent.click(screen.getByTestId('notice-withdraw'));
    expect(client.withdrawNotice).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('notice-withdraw-sheet-confirm'));
    await waitFor(() => expect(client.withdrawNotice).toHaveBeenCalledWith('n1'));
    expect((await screen.findByTestId('notice-done')).textContent).toBe('Notice withdrawn');
    expect(await screen.findByTestId('notice-withdrawn')).toBeTruthy();
    expect(screen.getByTestId('notice-withdrawn-at').textContent).toContain(
      '31\u00a0Dec\u00a02026',
    );
    expect(screen.queryByTestId('notice-withdraw')).toBeNull();
  });
});
