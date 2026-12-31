/**
 * wave 5: every Staff screen rendered through the harness, with its main action.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { AttendanceRequest, LeaveRequest } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { dayRow, LINE, OWNER_HR, RUN, STORED } from '../../../test-support/staff';
import { StaffAdvancesScreen, StaffGiveAdvanceScreen } from './StaffAdvancesScreen';
import { StaffHomeScreen } from './StaffHomeScreen';
import { StaffNewNoticeScreen, StaffNoticesScreen } from './StaffNoticesScreen';
import { StaffPeopleScreen } from './StaffPeopleScreen';
import { StaffPersonFormScreen } from './StaffPersonFormScreen';
import { StaffPersonScreen } from './StaffPersonScreen';
import { StaffRecordLeaveScreen } from './StaffRecordLeaveScreen';
import { StaffRequestsScreen } from './StaffRequestsScreen';
import { StaffSalariesScreen } from './StaffSalariesScreen';
import { StaffSalaryLineScreen } from './StaffSalaryLineScreen';
import { StaffSalaryMonthScreen } from './StaffSalaryMonthScreen';
import { StaffSettingsScreen } from './StaffSettingsScreen';
import { StaffTodayScreen } from './StaffTodayScreen';

const owner = (overrides: Parameters<typeof fakeClient>[0] = {}) =>
  fakeClient({ shopAccess: async () => OWNER_HR, ...overrides });

const PAGE = { page: 0, size: 50, totalItems: 1, totalPages: 1 };

describe('Staff', () => {
  it('lists every area for the owner, with server lines, and opens one', async () => {
    const client = owner({
      attendanceDaily: async () => ({
        date: '2026-12-31',
        locked: false,
        rows: [dayRow({ employeeId: 'a', status: 'PRESENT', source: 'MARK' }), dayRow()],
      }),
      employees: async () => ({ items: [], page: { ...PAGE, totalItems: 14 } }),
    });
    renderScreen(<StaffHomeScreen />, { client });
    expect(await screen.findByTestId('staff-home-salaries')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('staff-home-today').textContent).toContain('1 in · 1 not marked'),
    );
    expect(screen.getByTestId('staff-home-people').textContent).toContain('14 active');
    expect(screen.getByTestId('staff-home-requests').textContent).toContain('Nothing waiting');
    fireEvent.click(screen.getByTestId('staff-home-requests'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRequests');
  });

  it('shows a lock line under plan enforcement, and nothing for a login without HR', async () => {
    renderScreen(<StaffHomeScreen />, {
      client: owner({
        planEntitlements: async () => ({
          planCode: 'BASIC',
          features: [],
          enforcement: 'ENFORCE',
          expiresAt: null,
        }),
      }),
    });
    await waitFor(() =>
      expect(screen.getByTestId('staff-home-salaries').textContent).toContain('Not in your plan'),
    );
  });

  it('a login with no HR permission sees why', async () => {
    renderScreen(<StaffHomeScreen />);
    expect((await screen.findByTestId('staff-home-none')).textContent).toContain(
      'You do not have access',
    );
  });
});

describe('Today', () => {
  it('one tap saves that row, sending its sessions and note back', async () => {
    const row = dayRow({
      status: 'PRESENT',
      source: 'MARK',
      sessions: [{ in: '09:00', out: '18:00' }],
      note: 'ok',
    });
    const client = owner({
      attendanceDaily: async () => ({ date: '2026-12-31', locked: false, rows: [row] }),
      saveAttendance: async () => [{ ...row, status: 'HALF_DAY' }],
    });
    renderScreen(<StaffTodayScreen />, { client });
    // The marks are words, not bare letters.
    expect((await screen.findByTestId('today-row-e1-mark-PRESENT')).textContent).toBe('Present');
    expect(screen.getByTestId('today-row-e1-mark-ABSENT').textContent).toBe('Absent');
    expect(screen.getByTestId('today-row-e1-mark-HALF_DAY').textContent).toBe('Half day');
    fireEvent.click(await screen.findByTestId('today-row-e1-mark-HALF_DAY'));
    await waitFor(() =>
      expect(client.saveAttendance).toHaveBeenCalledWith([
        {
          employeeId: 'e1',
          date: '2026-12-31',
          status: 'HALF_DAY',
          note: 'ok',
          sessions: [{ in: '09:00', out: '18:00' }],
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByTestId('today-row-e1-open').textContent).toContain('Half day'),
    );
  });

  it('asks for a reason first when the person uses the app, then marks the rest present', async () => {
    const client = owner({
      attendanceDaily: async () => ({
        date: '2026-12-31',
        locked: false,
        rows: [dayRow({ markReasonRequired: true })],
      }),
      saveAttendance: async () => [],
      markUnmarkedPresent: async () => ({ marked: 1 }),
    });
    renderScreen(<StaffTodayScreen />, { client });
    fireEvent.click(await screen.findByTestId('today-row-e1-mark-PRESENT'));
    expect(client.saveAttendance).not.toHaveBeenCalled();
    // Use is never dead: without a reason it says so.
    fireEvent.click(await screen.findByTestId('today-reason-done'));
    expect(screen.getByTestId('today-reason-problem').textContent).toBe('Choose a reason');
    expect(client.saveAttendance).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('today-reason-chips-NO_NETWORK'));
    fireEvent.click(screen.getByTestId('today-reason-done'));
    await waitFor(() =>
      expect(client.saveAttendance).toHaveBeenCalledWith([
        expect.objectContaining({ status: 'PRESENT', reason: 'NO_NETWORK', reasonText: null }),
      ]),
    );
    fireEvent.click(screen.getByTestId('today-mark-all'));
    fireEvent.click(await screen.findByTestId('today-reason-chips-FORGOT_PHONE'));
    fireEvent.click(screen.getByTestId('today-reason-done'));
    await waitFor(() =>
      expect(client.markUnmarkedPresent).toHaveBeenCalledWith({
        dates: ['2026-12-31'],
        reason: 'FORGOT_PHONE',
        reasonText: null,
      }),
    );
  });

  it('a finalised month is read only', async () => {
    renderScreen(<StaffTodayScreen />, {
      client: owner({
        attendanceDaily: async () => ({ date: '2026-12-31', locked: true, rows: [dayRow()] }),
      }),
    });
    expect(await screen.findByTestId('today-locked')).toBeTruthy();
    expect(screen.queryByTestId('today-row-e1-mark')).toBeNull();
    expect(screen.queryByTestId('today-mark-all')).toBeNull();
  });
});

const ATTENDANCE: AttendanceRequest = {
  id: 'a1',
  employeeId: 'e2',
  employeeCode: 'EMP-002',
  employeeName: 'Asha',
  date: '2026-12-30',
  checkIn: '09:00',
  checkOut: '18:00',
  reason: 'FORGOT',
  note: 'phone at home',
  status: 'PENDING',
  createdAt: '2026-12-30T12:00:00Z',
  sessions: [
    { in: '09:00', out: '13:00' },
    { in: '14:00', out: '18:00' },
  ],
};

const LEAVE = {
  id: 'l1',
  employeeId: 'e1',
  employeeCode: 'EMP-001',
  employeeName: 'Ravi',
  leaveTypeId: 'lt1',
  leaveTypeName: 'Casual',
  fromDate: '2027-01-02',
  toDate: '2027-01-03',
  halfDay: false,
  days: 2,
  reason: 'Family function',
  status: 'PENDING',
  origin: 'SELF_SERVICE',
  leaveYear: '2027',
  createdAt: '2026-12-29T10:00:00Z',
  cancelRequestedAt: null,
  cancelReason: null,
} as LeaveRequest;

describe('Requests', () => {
  it('approves an attendance request as asked, and rejects leave with a note', async () => {
    const client = owner({
      attendanceRequests: async () => ({
        items: [ATTENDANCE],
        page: 0,
        size: 50,
        totalItems: 1,
        pending: 1,
      }),
      leaveRequests: async (status: string) => ({
        items: status === 'PENDING' ? [LEAVE] : [],
        page: { page: 0, size: 100, totalItems: status === 'PENDING' ? 1 : 0, totalPages: 1 },
      }),
      approveAttendanceRequest: async () => ({ ...ATTENDANCE, status: 'APPROVED' }),
      decideLeave: async () => ({ ...LEAVE, status: 'REJECTED' }),
    });
    renderScreen(<StaffRequestsScreen />, { client });
    expect((await screen.findByTestId('request-a1')).textContent).toContain(
      '09:00–13:00, 14:00–18:00',
    );
    expect(screen.getByTestId('request-l1').textContent).toContain(
      'Casual · 2\u00a0Jan\u00a02027 to 3\u00a0Jan\u00a02027 · 2 days',
    );
    fireEvent.click(screen.getByTestId('request-a1-approve'));
    await waitFor(() => expect(client.approveAttendanceRequest).toHaveBeenCalledWith('a1'));
    await screen.findByTestId('requests-done');
    fireEvent.click(screen.getByTestId('request-l1-reject'));
    fireEvent.change(await screen.findByTestId('requests-reject-sheet-note-input'), {
      target: { value: 'Busy week' },
    });
    fireEvent.click(screen.getByTestId('requests-reject-sheet-confirm'));
    await waitFor(() =>
      expect(client.decideLeave).toHaveBeenCalledWith('l1', 'reject', 'Busy week'),
    );
  });

  it('a joiner who looks like someone is reviewed: link to them', async () => {
    const join = {
      id: 'j1',
      name: 'Meena',
      phone: '9876500009',
      email: null,
      photoUrl: null,
      requestedAt: '2026-12-27T08:00:00Z',
      status: 'PENDING' as const,
      hasPossibleMatch: true,
    };
    const client = owner({
      hrJoinRequests: async () => ({
        items: [join],
        pendingCount: 1,
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }),
      joinRequest: async () => ({
        ...join,
        possibleMatch: {
          employeeId: 'e7',
          code: 'EMP-007',
          name: 'Meena K',
          status: 'ACTIVE',
          linked: false,
        },
      }),
      approveJoinRequest: async () => ({ id: 'j1', outcome: 'APPROVED_LINKED', employeeId: 'e7' }),
    });
    renderScreen(<StaffRequestsScreen />, { client });
    fireEvent.click(await screen.findByTestId('request-j1-approve'));
    fireEvent.click(await screen.findByTestId('requests-review-link'));
    await waitFor(() =>
      expect(client.approveJoinRequest).toHaveBeenCalledWith('j1', {
        mode: 'LINK',
        employeeId: 'e7',
      }),
    );
  });
});

describe('Record leave', () => {
  it('shows the server preview, does not save a refused leave, then records', async () => {
    route.params = { employeeId: 'e1', date: '2027-01-02' };
    let blocked = true;
    const client = owner({
      employees: async () => ({ items: [STORED], page: PAGE }),
      leaveTypes: async () => [
        {
          id: 'lt1',
          name: 'Casual',
          paid: true,
          yearlyQuotaDays: 12,
          joinRule: 'MONTHLY',
          maxConsecutiveDays: 3,
          active: true,
          systemDefault: 'CASUAL',
        },
      ],
      previewLeave: async () => ({
        days: 1,
        paid: true,
        available: 4,
        exceedsBalance: false,
        leaveYear: '2027',
        maxConsecutiveDays: 3,
        consecutiveDays: 1,
        blocked,
        blockedCode: blocked ? 'X' : null,
        blockedMessage: blocked ? 'These dates are all week-offs or holidays' : null,
      }),
      recordLeave: async () => LEAVE,
    });
    renderScreen(<StaffRecordLeaveScreen />, { client });
    expect((await screen.findByTestId('record-leave-preview')).textContent).toContain(
      'These dates are all week-offs or holidays',
    );
    // The button is never dead: pressing it with a refused leave sends nothing.
    expect(screen.getByTestId('record-leave-save').getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(screen.getByTestId('record-leave-save'));
    expect(client.recordLeave).not.toHaveBeenCalled();
    blocked = false;
    fireEvent.click(screen.getByTestId('record-leave-part-HALF'));
    await waitFor(() =>
      expect(screen.getByTestId('record-leave-preview').textContent).toContain(
        '1 day\u00a0· 4 left in 2027',
      ),
    );
    fireEvent.click(screen.getByTestId('record-leave-save'));
    await waitFor(() =>
      expect(client.recordLeave).toHaveBeenCalledWith({
        employeeId: 'e1',
        leaveTypeId: 'lt1',
        fromDate: '2027-01-02',
        toDate: '2027-01-02',
        halfDay: true,
        reason: null,
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('with nobody picked the button says what is missing, and the message goes on a pick', async () => {
    route.params = undefined;
    const client = owner({
      employees: async () => ({ items: [STORED], page: PAGE }),
      leaveTypes: async () => [],
      recordLeave: async () => LEAVE,
    });
    renderScreen(<StaffRecordLeaveScreen />, { client });
    fireEvent.click(await screen.findByTestId('record-leave-save'));
    expect(screen.getByTestId('record-leave-person-error').textContent).toBe('Pick the person');
    expect(screen.getByTestId('record-leave-type-error').textContent).toBe('Pick the leave type');
    expect(client.recordLeave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('record-leave-person-button'));
    fireEvent.click(await screen.findByTestId('record-leave-person-sheet-option-e1'));
    expect(screen.queryByTestId('record-leave-person-error')).toBeNull();
  });
});

describe('People', () => {
  it('lists active people by default and opens one', async () => {
    const client = owner({ employees: async () => ({ items: [STORED], page: PAGE }) });
    renderScreen(<StaffPeopleScreen />, { client });
    expect((await screen.findByTestId('people-row-e1')).textContent).toContain('EMP-004 · Cashier');
    expect(client.employees).toHaveBeenCalledWith({ q: '', status: 'ACTIVE', size: 100 });
    fireEvent.click(screen.getByTestId('people-row-e1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPerson', { id: 'e1' });
    fireEvent.click(screen.getByTestId('people-filter-ALL'));
    await waitFor(() =>
      expect(client.employees).toHaveBeenLastCalledWith({ q: '', status: null, size: 100 }),
    );
  });

  it('a person shows pay and leave left from the server; Edit and Mark as left', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      employee: async () => STORED,
      leaveBalances: async () => [
        {
          employeeId: 'e1',
          code: 'EMP-004',
          name: 'Ravi Kumar',
          leaveYear: '2026',
          balances: [
            {
              leaveTypeId: 'lt1',
              leaveTypeName: 'Casual',
              paid: true,
              quota: 12,
              used: 8,
              available: 4,
            },
          ],
        },
      ],
      exitEmployee: async () => ({ ...STORED, status: 'EXITED' }),
    });
    renderScreen(<StaffPersonScreen />, { client });
    expect((await screen.findByTestId('person-pay')).textContent).toContain(
      '₹\u00a015,000.00 a month',
    );
    expect(screen.getByTestId('person-balances').textContent).toContain('Casual 4 left');
    fireEvent.click(screen.getByTestId('person-edit'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonForm', { id: 'e1' });
    fireEvent.click(screen.getByTestId('person-more'));
    fireEvent.click(await screen.findByTestId('person-more-exit'));
    expect((await screen.findByTestId('person-exit')).textContent).toContain('cannot be undone');
    fireEvent.click(screen.getByTestId('person-exit-confirm'));
    await waitFor(() => expect(client.exitEmployee).toHaveBeenCalledWith('e1', expect.any(String)));
  });

  it('an edit sends the whole stored record with the revision', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      employee: async () => STORED,
      employees: async () => ({ items: [STORED], page: PAGE }),
      updateEmployee: async () => STORED,
    });
    renderScreen(<StaffPersonFormScreen />, { client });
    fireEvent.change(await screen.findByTestId('person-form-name-input'), {
      target: { value: 'Ravi K' },
    });
    fireEvent.click(screen.getByTestId('person-form-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({
          name: 'Ravi K',
          workStart: '07:00',
          breakMinutes: 30,
          paymentMethod: 'BANK',
          payType: null,
          revision: 7,
        }),
      ),
    );
  });

  it('a new person: the server refusal shows word for word', async () => {
    const client = owner({
      createEmployee: async () => {
        throw new ServerRefusal(409, 'This employee code is already used in this shop');
      },
    });
    renderScreen(<StaffPersonFormScreen />, { client });
    fireEvent.change(await screen.findByTestId('person-form-name-input'), {
      target: { value: 'Asha' },
    });
    fireEvent.click(screen.getByTestId('person-form-save'));
    expect((await screen.findByTestId('person-form-save-error')).textContent).toContain(
      'This employee code is already used in this shop',
    );
  });
});

describe('Salaries', () => {
  it('lists months with the server net and starts one', async () => {
    const client = owner({
      payrollRuns: async () => [{ ...RUN, lines: null }],
      hrSettings: async () => ({ currentSalaryPeriod: '2026-12' }),
      startPayrollRun: async () => ({ ...RUN, id: 'r2', period: '2026-12', status: 'DRAFT' }),
    });
    renderScreen(<StaffSalariesScreen />, { client });
    const run = await screen.findByTestId('salaries-run-2026-11');
    expect(run.textContent).toContain('Finalised\u00a0· 1 people');
    expect(screen.getByTestId('salaries-run-2026-11-amount').textContent).toBe('₹\u00a014,000.00');
    fireEvent.click(screen.getByTestId('salaries-start'));
    fireEvent.click(await screen.findByTestId('salaries-month-sheet-option-2026-12'));
    await waitFor(() => expect(client.startPayrollRun).toHaveBeenCalledWith('2026-12'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryMonth', { runId: 'r2' });
  });

  it('finalise shows the server 422 refusal word for word in the sheet', async () => {
    route.params = { runId: 'r1' };
    const client = owner({
      payrollRun: async () => ({ ...RUN, status: 'DRAFT' }),
      finalisePayrollRun: async () => {
        throw new ServerRefusal(
          422,
          '2 employee(s) have unmarked days in this month. Mark them first',
        );
      },
    });
    renderScreen(<StaffSalaryMonthScreen />, { client });
    expect((await screen.findByTestId('month-net')).textContent).toContain('₹\u00a014,000.00');
    expect(screen.queryByTestId('month-pay-all')).toBeNull();
    fireEvent.click(screen.getByTestId('month-finalise'));
    fireEvent.click(await screen.findByTestId('month-finalise-sheet-confirm'));
    expect((await screen.findByTestId('month-finalise-sheet-error')).textContent).toContain(
      '2 employee(s) have unmarked days in this month. Mark them first',
    );
  });

  it('pays one person through the server payment, then shares the payslip', async () => {
    route.params = { runId: 'r1', lineId: 'l1' };
    let paid = false;
    const client = owner({
      payrollRun: async () => ({
        ...RUN,
        lines: [paid ? { ...LINE, paymentStatus: 'PAID', paidAt: '2026-12-31' } : LINE],
      }),
      paySalaries: async () => {
        paid = true;
        return {
          paymentBatchId: 'b1',
          journalEntryId: 'j1',
          paid: 1,
          lines: [{ lineId: 'l1', status: 'PAID', error: null }],
        };
      },
    });
    const { services } = renderScreen(<StaffSalaryLineScreen />, { client });
    expect((await screen.findByTestId('line-deductions')).textContent).toContain('Advance cut');
    expect(screen.getByTestId('line-still-owed').textContent).toContain('₹\u00a02,000.00');
    fireEvent.click(screen.getByTestId('line-pay'));
    fireEvent.click(await screen.findByTestId('line-pay-method-UPI'));
    fireEvent.click(screen.getByTestId('line-pay-confirm'));
    fireEvent.click(screen.getByTestId('line-pay-confirm'));
    await waitFor(() => expect(client.paySalaries).toHaveBeenCalledTimes(1));
    expect(client.paySalaries).toHaveBeenCalledWith('r1', {
      lineIds: ['l1'],
      date: expect.any(String),
      method: 'UPI',
      reference: null,
    });
    fireEvent.click(await screen.findByTestId('line-share'));
    await waitFor(() =>
      expect(services.invoices.sharePdf).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('/lines/l1/payslip') }),
        'payslip-EMP-004-2026-11.pdf',
      ),
    );
  });
});

describe('Advances', () => {
  it('shows what the server says is still owed', async () => {
    renderScreen(<StaffAdvancesScreen />, {
      client: owner({
        advances: async () => [
          {
            id: 'ad1',
            employeeId: 'e1',
            employeeCode: 'EMP-004',
            employeeName: 'Ravi',
            date: '2026-11-05',
            amount: 3000,
            monthlyDeduction: 1000,
            paidBy: 'CASH',
            note: null,
            status: 'ACTIVE',
            recovered: 1000,
            outstanding: 2000,
            journalPosted: true,
            createdAt: null,
          },
        ],
      }),
    });
    expect((await screen.findByTestId('advance-ad1-amount-line')).textContent).toContain(
      'Owed ₹\u00a02,000.00',
    );
    fireEvent.click(screen.getByTestId('advances-give'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffGiveAdvance');
  });

  it('Give with nothing typed says what is missing under each field; a fix clears it', async () => {
    const client = owner({
      employees: async () => ({ items: [STORED], page: PAGE }),
      giveAdvance: async () => ({}),
    });
    renderScreen(<StaffGiveAdvanceScreen />, { client });
    const save = await screen.findByTestId('give-advance-save');
    expect(save.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(save);
    expect(screen.getByTestId('give-advance-person-error').textContent).toBe('Pick the person');
    expect(screen.getByTestId('give-advance-amount-error').textContent).toBe('Write the amount');
    expect(screen.getByTestId('give-advance-cut-error').textContent).toBe(
      'Write how much to cut each month',
    );
    expect(client.giveAdvance).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('give-advance-amount-input'), { target: { value: '500' } });
    expect(screen.queryByTestId('give-advance-amount-error')).toBeNull();
    fireEvent.change(screen.getByTestId('give-advance-cut-input'), { target: { value: '900' } });
    fireEvent.click(save);
    expect(screen.getByTestId('give-advance-cut-error').textContent).toBe(
      'The monthly cut cannot be more than the advance',
    );
  });

  it('gives an advance with one request, however often Give is tapped', async () => {
    let finish: () => void = () => undefined;
    const client = owner({
      employees: async () => ({ items: [STORED], page: PAGE }),
      giveAdvance: () =>
        new Promise((resolve) => {
          finish = () => resolve({});
        }),
    });
    renderScreen(<StaffGiveAdvanceScreen />, { client });
    fireEvent.click(await screen.findByTestId('give-advance-person-button'));
    fireEvent.click(await screen.findByTestId('give-advance-person-sheet-option-e1'));
    fireEvent.change(screen.getByTestId('give-advance-amount-input'), {
      target: { value: '3000' },
    });
    fireEvent.change(screen.getByTestId('give-advance-cut-input'), { target: { value: '1000' } });
    fireEvent.click(screen.getByTestId('give-advance-save'));
    fireEvent.click(screen.getByTestId('give-advance-save'));
    finish();
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.giveAdvance).toHaveBeenCalledTimes(1);
    expect(client.giveAdvance).toHaveBeenCalledWith({
      employeeId: 'e1',
      date: expect.any(String),
      amount: 3000,
      monthlyDeduction: 1000,
      paidBy: 'CASH',
      note: null,
    });
  });
});

describe('Notices', () => {
  it('lists sent notices with read counts', async () => {
    renderScreen(<StaffNoticesScreen />, {
      client: owner({
        notices: async () => ({
          items: [
            {
              id: 'n1',
              title: 'Shop closed',
              body: 'Closed on Sunday',
              important: true,
              audience: 'EVERYONE',
              status: 'ACTIVE',
              sentByName: 'Rakesh',
              createdAt: '2026-12-30T10:00:00Z',
              recipientCount: 5,
              readCount: 3,
              recipients: null,
            },
          ],
          page: 0,
          size: 50,
          totalItems: 1,
        }),
      }),
    });
    const card = await screen.findByTestId('notice-n1');
    expect(card.textContent).toContain('Important: Shop closed');
    expect(card.textContent).toContain('3 of 5 read');
  });

  it('Send with nothing written says what is missing; nobody on the app means no button', async () => {
    const client = owner({
      noticeRecipients: async () => [
        { employeeId: 'e1', code: 'EMP-004', name: 'Ravi', designation: null, read: false },
      ],
      sendNotice: async () => ({}),
    });
    const first = renderScreen(<StaffNewNoticeScreen />, { client });
    fireEvent.click(await screen.findByTestId('new-notice-send'));
    expect(screen.getByTestId('new-notice-title-error').textContent).toBe('Write a title');
    expect(screen.getByTestId('new-notice-body-error').textContent).toBe('Write the notice');
    expect(client.sendNotice).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('new-notice-title-input'), { target: { value: 'Hi' } });
    expect(screen.queryByTestId('new-notice-title-error')).toBeNull();
    first.unmount();
    renderScreen(<StaffNewNoticeScreen />, { client: owner({ noticeRecipients: async () => [] }) });
    expect(await screen.findByTestId('new-notice-nobody')).toBeTruthy();
    expect(screen.queryByTestId('new-notice-send')).toBeNull();
  });

  it('sends a notice to chosen people once', async () => {
    const client = owner({
      noticeRecipients: async () => [
        { employeeId: 'e1', code: 'EMP-004', name: 'Ravi', designation: null, read: false },
        { employeeId: 'e2', code: 'EMP-005', name: 'Asha', designation: null, read: false },
      ],
      sendNotice: async () => ({}),
    });
    renderScreen(<StaffNewNoticeScreen />, { client });
    fireEvent.change(await screen.findByTestId('new-notice-title-input'), {
      target: { value: 'Stock count' },
    });
    fireEvent.change(screen.getByTestId('new-notice-body-input'), {
      target: { value: 'Come at 8 tomorrow' },
    });
    fireEvent.click(screen.getByTestId('new-notice-audience-CHOSEN'));
    fireEvent.click(screen.getByTestId('new-notice-people-button'));
    fireEvent.click(await screen.findByTestId('new-notice-person-e2'));
    fireEvent.click(screen.getByTestId('new-notice-choose-done'));
    fireEvent.click(screen.getByTestId('new-notice-send'));
    fireEvent.click(screen.getByTestId('new-notice-send'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.sendNotice).toHaveBeenCalledTimes(1);
    expect(client.sendNotice).toHaveBeenCalledWith({
      title: 'Stock count',
      body: 'Come at 8 tomorrow',
      important: false,
      audience: 'CHOSEN',
      employeeIds: ['e2'],
    });
  });
});

describe('HR settings', () => {
  const settings = {
    saved: true,
    currentWeeklyOffDays: ['SUNDAY'],
    currentSalaryPeriod: '2026-12',
    workStart: '09:00',
    workEnd: '21:00',
    graceMinutes: 15,
    payCycleStartDay: 1,
    leaveYearStartMonth: 'JANUARY',
    statutory: { pfEnabled: false, esiEnabled: false, ptEnabled: false },
    shifts: [{ id: 's1', name: 'Morning', activeEmployees: 3 }],
  };
  const casual = {
    id: 'lt1',
    name: 'Casual',
    paid: true,
    yearlyQuotaDays: 12,
    joinRule: 'MONTHLY' as const,
    maxConsecutiveDays: 3,
    active: true,
    systemDefault: 'CASUAL' as const,
  };

  it('adds a holiday (the duplicate refusal shows word for word) and switches a leave type off', async () => {
    const client = owner({
      hrSettings: async () => settings,
      leaveTypes: async () => [casual],
      addHoliday: async () => {
        throw new ServerRefusal(409, 'This date is already a holiday');
      },
      updateLeaveType: async () => ({ ...casual, active: false }),
    });
    renderScreen(<StaffSettingsScreen />, { client });
    expect((await screen.findByTestId('hr-settings-summary')).textContent).toContain(
      'Weekly off: Sunday',
    );
    expect(screen.getByTestId('hr-settings-summary').textContent).toContain('Morning: 3 people');
    fireEvent.click(screen.getByTestId('hr-settings-add-holiday'));
    fireEvent.change(await screen.findByTestId('holiday-sheet-name-input'), {
      target: { value: 'Pongal' },
    });
    fireEvent.click(screen.getByTestId('holiday-sheet-save'));
    expect((await screen.findByTestId('holiday-sheet-error')).textContent).toContain(
      'This date is already a holiday',
    );
    fireEvent.click(screen.getByTestId('holiday-sheet-close'));
    fireEvent.click(await screen.findByTestId('hr-settings-type-lt1'));
    fireEvent.click(await screen.findByTestId('type-sheet-active-OFF'));
    fireEvent.click(screen.getByTestId('type-sheet-save'));
    await waitFor(() =>
      expect(client.updateLeaveType).toHaveBeenCalledWith('lt1', {
        name: 'Casual',
        paid: true,
        yearlyQuotaDays: 12,
        maxConsecutiveDays: 3,
        joinRule: null,
        active: false,
      }),
    );
  });
});
