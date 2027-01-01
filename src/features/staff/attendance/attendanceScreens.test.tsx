/**
 * Parity (staff, attendance): every new attendance screen rendered through the harness with its
 * main action, and what this part added to Today and Requests.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LeaveBalanceRow } from '../../../api/contracts';
import type {
  AttendanceRequestFull,
  LeaveRequestFull,
  MonthCell,
  MonthRegister,
} from '../../../api/staffAttendanceCalls';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { dayRow, OWNER_HR } from '../../../../test-support/staff';
import { monthRow } from '../../../../test-support/staff-attendance-fakes';
import { StaffRequestsScreen } from '../StaffRequestsScreen';
import { StaffTodayScreen } from '../StaffTodayScreen';
import { StaffAttendanceApproveScreen } from './StaffAttendanceApproveScreen';
import { StaffAttendanceRequestsScreen } from './StaffAttendanceRequestsScreen';
import { StaffDayScreen } from './StaffDayScreen';
import { StaffLeaveBalancesScreen } from './StaffLeaveBalancesScreen';
import { StaffLeaveScreen } from './StaffLeaveScreen';
import { StaffPersonMonthScreen } from './StaffPersonMonthScreen';
import { StaffRegisterScreen } from './StaffRegisterScreen';

const owner = (overrides: Parameters<typeof fakeClient>[0] = {}) =>
  fakeClient({ shopAccess: async () => OWNER_HR, ...overrides });

const viewer = (overrides: Parameters<typeof fakeClient>[0] = {}) =>
  fakeClient({
    shopAccess: async () => ({
      ...OWNER_HR,
      owner: false,
      role: 'STAFF',
      hr: { permissions: ['VIEW_ATTENDANCE'], employeeId: null },
    }),
    ...overrides,
  });

const DATES = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];
const P: MonthCell = { status: 'PRESENT', markSource: 'BIOMETRIC_APP', workedMinutes: 480 };
const U: MonthCell = { status: 'UNMARKED' };

function month(overrides: Partial<MonthRegister> = {}): MonthRegister {
  return {
    period: '2026-11',
    locked: false,
    dates: DATES,
    rows: [
      monthRow([P, { ...P, late: true }, U, { status: 'WEEK_OFF' }], {
        present: 2,
        unmarked: 1,
        lateDays: 1,
        weekOff: 1,
        workedMinutes: 960,
      }),
      monthRow(
        [P, P, { status: 'ABSENT' }, { status: 'WEEK_OFF' }],
        { present: 2, absent: 1, weekOff: 1, workedMinutes: 900 },
        { employeeId: 'e2', code: 'EMP-002', name: 'Asha Devi' },
      ),
    ],
    ...overrides,
  };
}

describe('Month register', () => {
  it('lists each person with the server totals, opens their month and shares the Excel file', async () => {
    route.params = { month: '2026-11' };
    const client = owner({ attendanceMonth: async () => month() });
    const { services } = renderScreen(<StaffRegisterScreen />, { client });
    const row = await screen.findByTestId('register-row-e1');
    expect(client.attendanceMonth).toHaveBeenCalledWith('2026-11');
    expect(row.textContent).toContain('Present 2');
    expect(row.textContent).toContain('Not marked 1\u00a0· Late 1\u00a0· 16 h');
    expect(screen.getByTestId('register-month-label').textContent).toContain('Nov\u00a02026');
    expect(screen.getByTestId('register-filter-UNMARKED').textContent).toBe('Not marked 1');
    fireEvent.click(row);
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonMonth', {
      employeeId: 'e1',
      month: '2026-11',
    });
    fireEvent.click(screen.getByTestId('register-share'));
    await waitFor(() =>
      expect(services.invoices.shareFile).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('period=2026-11') }),
        'attendance-2026-11.xlsx',
        'xlsx',
      ),
    );
    // One month back reads that month.
    fireEvent.click(screen.getByTestId('register-month-back'));
    await waitFor(() => expect(client.attendanceMonth).toHaveBeenLastCalledWith('2026-10'));
  });

  it('under "Not marked" the main button marks those days Present, after asking', async () => {
    route.params = { month: '2026-11', unmarked: true };
    const client = owner({
      attendanceMonth: async () => month(),
      markUnmarkedPresent: async () => ({ marked: 1 }),
    });
    renderScreen(<StaffRegisterScreen />, { client });
    expect(await screen.findByTestId('register-row-e1')).toBeTruthy();
    // Only the person with a day not marked is listed.
    expect(screen.queryByTestId('register-row-e2')).toBeNull();
    fireEvent.click(screen.getByTestId('register-mark-all'));
    expect(client.markUnmarkedPresent).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('register-mark-confirm-confirm'));
    await waitFor(() =>
      expect(client.markUnmarkedPresent).toHaveBeenCalledWith({
        dates: ['2026-11-03'],
        employeeIds: ['e1'],
        reason: null,
        reasonText: null,
      }),
    );
    expect((await screen.findByTestId('register-done')).textContent).toBe('1 day marked Present');
  });

  it('works the days out again from More and says what the server did; a refusal shows', async () => {
    route.params = { month: '2026-11' };
    let refuse = false;
    const client = owner({
      attendanceMonth: async () => month(),
      rederiveAttendance: async () => {
        if (refuse) {
          throw new ServerRefusal(
            409,
            'Payroll for this month is finalised, so it cannot be changed',
          );
        }
        return {
          period: '2026-11',
          from: '2026-11-01',
          to: '2026-11-30',
          updated: 2,
          unchanged: 5,
          handMarked: 1,
          skipped: 0,
        };
      },
    });
    renderScreen(<StaffRegisterScreen />, { client });
    fireEvent.click(await screen.findByTestId('register-more'));
    fireEvent.click(await screen.findByTestId('register-more-rederive'));
    fireEvent.click(await screen.findByTestId('register-rederive-confirm-confirm'));
    await waitFor(() => expect(client.rederiveAttendance).toHaveBeenCalledWith('2026-11'));
    expect((await screen.findByTestId('register-done')).textContent).toBe(
      '2 days worked out again. 1 day marked by hand was left as it is.',
    );
    refuse = true;
    fireEvent.click(screen.getByTestId('register-more'));
    fireEvent.click(await screen.findByTestId('register-more-rederive'));
    fireEvent.click(await screen.findByTestId('register-rederive-confirm-confirm'));
    expect((await screen.findByTestId('register-action-error')).textContent).toContain(
      'Payroll for this month is finalised, so it cannot be changed',
    );
  });

  it('a finalised month is read only, and a login that only views gets no More', async () => {
    route.params = { month: '2026-11' };
    renderScreen(<StaffRegisterScreen />, {
      client: owner({ attendanceMonth: async () => month({ locked: true }) }),
    });
    expect((await screen.findByTestId('register-locked')).textContent).toContain('Nov\u00a02026');
    expect(screen.queryByTestId('register-more')).toBeNull();
    fireEvent.click(screen.getByTestId('register-filter-UNMARKED'));
    expect(screen.queryByTestId('register-mark-all')).toBeNull();
  });
});

describe('Person month', () => {
  it('draws the month as a calendar with a letter on every day, and opens a day', async () => {
    route.params = { employeeId: 'e1', month: '2026-11' };
    const client = owner({
      attendanceMonth: async () => ({ ...month(), rows: [month().rows[0]] }),
    });
    renderScreen(<StaffPersonMonthScreen />, { client });
    expect((await screen.findByTestId('person-month-name')).textContent).toBe('Ravi Kumar');
    expect(client.attendanceMonth).toHaveBeenCalledWith('2026-11', 'e1');
    expect(screen.getByTestId('person-month-day-2026-11-01').textContent).toBe('1P');
    expect(screen.getByTestId('person-month-day-2026-11-02').textContent).toBe('2P!');
    expect(screen.getByTestId('person-month-day-2026-11-03').textContent).toBe('3?');
    expect(screen.getByTestId('person-month-day-2026-11-04').textContent).toBe('4W');
    expect(screen.getByTestId('person-month-day-2026-11-02').getAttribute('aria-label')).toContain(
      'Present, Late, 8 h',
    );
    expect(screen.getByTestId('person-month-stat-present').textContent).toBe('2Present');
    expect(screen.getByTestId('person-month-stat-hours').textContent).toBe('16 hWorked');
    expect(screen.getByTestId('person-month-legend').textContent).toContain('Not marked');
    fireEvent.click(screen.getByTestId('person-month-day-2026-11-03'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffDay', {
      employeeId: 'e1',
      date: '2026-11-03',
    });
  });

  it("marks this person's days not marked as Present, with a reason when they use the app", async () => {
    route.params = { employeeId: 'e1', month: '2026-11' };
    const row = { ...month().rows[0], markReasonRequired: true };
    const client = owner({
      attendanceMonth: async () => ({ ...month(), rows: [row] }),
      markUnmarkedPresent: async () => ({ marked: 1 }),
    });
    renderScreen(<StaffPersonMonthScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-month-mark-all'));
    fireEvent.click(await screen.findByTestId('person-month-mark-confirm-confirm'));
    fireEvent.click(await screen.findByTestId('person-month-reason-chips-NO_NETWORK'));
    fireEvent.click(screen.getByTestId('person-month-reason-done'));
    await waitFor(() =>
      expect(client.markUnmarkedPresent).toHaveBeenCalledWith({
        dates: ['2026-11-03'],
        employeeIds: ['e1'],
        reason: 'NO_NETWORK',
        reasonText: null,
      }),
    );
  });

  it('says so when the person did not work here that month; More links to leave', async () => {
    route.params = { employeeId: 'e9', month: '2026-11' };
    renderScreen(<StaffPersonMonthScreen />, {
      client: viewer({ attendanceMonth: async () => ({ ...month(), rows: [] }) }),
    });
    expect((await screen.findByTestId('person-month-not-here')).textContent).toContain(
      'did not work here in Nov\u00a02026',
    );
    expect(screen.queryByTestId('person-month-mark-all')).toBeNull();
    fireEvent.click(screen.getByTestId('person-month-more'));
    expect(screen.queryByTestId('person-month-more-leave')).toBeNull();
    fireEvent.click(await screen.findByTestId('person-month-more-balances'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffLeaveBalances', { employeeId: 'e9' });
  });
});

describe('Day', () => {
  const STORED = dayRow({
    date: '2026-12-30',
    status: 'PRESENT',
    source: 'MARK',
    markSource: 'MANUAL',
    sessions: [{ in: '09:00', out: '13:00' }],
    workedMinutes: 240,
    noPunchYet: false,
  });
  const register = (row = STORED) => ({ date: '2026-12-30', locked: false, rows: [row] });

  it('adds a second session, shows what is wrong under its box, then saves all sessions', async () => {
    route.params = { employeeId: 'e1', date: '2026-12-30' };
    const saved = {
      ...STORED,
      sessions: [
        { in: '09:00', out: '13:00' },
        { in: '14:00', out: '18:00' },
      ],
      workedMinutes: 480,
    };
    // The fake server holds the day: after the save, the next read answers the saved row.
    let held = STORED;
    const client = owner({
      attendanceDaily: async () => register(held),
      saveAttendance: async () => {
        held = saved;
        return [saved];
      },
    });
    renderScreen(<StaffDayScreen />, { client });
    expect((await screen.findByTestId('day-headline')).textContent).toContain(
      'Present\u00a0· 09:00–13:00',
    );
    expect(client.attendanceDaily).toHaveBeenCalledWith('2026-12-30');
    expect(screen.getByTestId('day-facts').textContent).toContain('4 h worked');
    // Nothing changed yet: the button says so instead of saving.
    fireEvent.click(screen.getByTestId('day-save'));
    expect(screen.getByTestId('day-nothing')).toBeTruthy();
    fireEvent.click(screen.getByTestId('day-sessions-add'));
    fireEvent.change(screen.getByTestId('day-sessions-1-in-input'), { target: { value: '1230' } });
    fireEvent.change(screen.getByTestId('day-sessions-1-out-input'), { target: { value: '1800' } });
    fireEvent.click(screen.getByTestId('day-save'));
    expect(screen.getByTestId('day-sessions-1-in-error').textContent).toBe(
      'Must be after the time before it',
    );
    expect(client.saveAttendance).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('day-sessions-1-in-input'), { target: { value: '1400' } });
    expect(screen.queryByTestId('day-sessions-1-in-error')).toBeNull();
    fireEvent.change(screen.getByTestId('day-note-input'), { target: { value: 'split shift' } });
    fireEvent.click(screen.getByTestId('day-save'));
    await waitFor(() =>
      expect(client.saveAttendance).toHaveBeenCalledWith([
        {
          employeeId: 'e1',
          date: '2026-12-30',
          status: 'PRESENT',
          note: 'split shift',
          sessions: [
            { in: '09:00', out: '13:00' },
            { in: '14:00', out: '18:00' },
          ],
          inTime: null,
          outTime: null,
        },
      ]),
    );
    expect((await screen.findByTestId('day-done')).textContent).toBe('Saved');
    await waitFor(() =>
      expect(screen.getByTestId('day-headline').textContent).toContain('09:00–13:00, 14:00–18:00'),
    );
  });

  it('asks for a reason when the person uses the app; Clear asks first; a refusal shows', async () => {
    route.params = { employeeId: 'e1', date: '2026-12-30' };
    const row = { ...STORED, markReasonRequired: true };
    let refuse = true;
    const client = owner({
      attendanceDaily: async () => register(row),
      saveAttendance: async () => {
        if (refuse) throw new ServerRefusal(409, 'Change or cancel the leave first (EMP-001)');
        return [dayRow({ date: '2026-12-30', noPunchYet: false })];
      },
    });
    renderScreen(<StaffDayScreen />, { client });
    fireEvent.click(await screen.findByTestId('day-mark-ABSENT'));
    // Absent takes no times.
    expect(screen.queryByTestId('day-sessions')).toBeNull();
    fireEvent.click(screen.getByTestId('day-save'));
    expect(client.saveAttendance).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('day-reason-chips-FORGOT_PHONE'));
    fireEvent.click(screen.getByTestId('day-reason-done'));
    await waitFor(() =>
      expect(client.saveAttendance).toHaveBeenCalledWith([
        expect.objectContaining({
          status: 'ABSENT',
          sessions: null,
          reason: 'FORGOT_PHONE',
          reasonText: null,
        }),
      ]),
    );
    expect((await screen.findByTestId('day-save-error')).textContent).toContain(
      'Change or cancel the leave first (EMP-001)',
    );
    refuse = false;
    fireEvent.click(screen.getByTestId('day-more'));
    fireEvent.click(await screen.findByTestId('day-more-clear'));
    fireEvent.click(await screen.findByTestId('day-clear-confirm-confirm'));
    fireEvent.click(await screen.findByTestId('day-reason-chips-NO_NETWORK'));
    fireEvent.click(screen.getByTestId('day-reason-done'));
    await waitFor(() =>
      expect(client.saveAttendance).toHaveBeenLastCalledWith([
        expect.objectContaining({ status: 'UNMARKED', note: null, reason: 'NO_NETWORK' }),
      ]),
    );
    expect((await screen.findByTestId('day-done')).textContent).toBe('Mark cleared');
  });

  it('a day never marked needs a mark before a note can be saved', async () => {
    route.params = { employeeId: 'e1', date: '2026-12-30' };
    const client = owner({
      attendanceDaily: async () => register(dayRow({ date: '2026-12-30' })),
    });
    renderScreen(<StaffDayScreen />, { client });
    fireEvent.change(await screen.findByTestId('day-note-input'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByTestId('day-save'));
    expect(screen.getByTestId('day-mark-error').textContent).toBe(
      'Choose Present, Absent or Half day',
    );
    fireEvent.click(screen.getByTestId('day-mark-PRESENT'));
    expect(screen.queryByTestId('day-mark-error')).toBeNull();
  });

  it('shows flags, the app punches under a hand mark, every punch and the history; read only when locked', async () => {
    route.params = { employeeId: 'e1', date: '2026-12-30' };
    const row = {
      ...STORED,
      late: true,
      lateFromBreak: true,
      flags: ['OUTSIDE_SHOP'],
      punchSessions: [{ in: '09:02', out: '18:10' }],
      note: 'came by bus',
    };
    const client = owner({
      attendanceDaily: async () => ({ date: '2026-12-30', locked: true, rows: [row] }),
      attendancePunches: async () => [
        {
          id: 'p1',
          employeeId: 'e1',
          at: '2026-12-30T03:32:00Z',
          time: '09:02',
          localDate: '2026-12-30',
          source: 'BIOMETRIC_APP',
          direction: 'IN',
          distanceMetres: 310,
          accuracyMetres: 12,
          flags: ['OUTSIDE_SHOP'],
          deviceModel: 'Pixel 7',
        },
      ],
      attendanceHistory: async () => ({
        employeeId: 'e1',
        date: '2026-12-30',
        status: 'PRESENT',
        source: 'MANUAL',
        markedAt: '2026-12-30T12:30:00Z',
        markedByUserId: 'u1',
        actorName: 'Rakesh Sharma',
        events: [],
        shiftName: 'Morning',
      }),
    });
    renderScreen(<StaffDayScreen />, { client });
    const flags = await screen.findByTestId('day-flags');
    expect(flags.textContent).toContain('Late from break');
    expect(flags.textContent).toContain('Outside the shop');
    expect(flags.textContent).toContain('Marked by hand');
    expect(screen.getByTestId('day-locked')).toBeTruthy();
    expect(screen.queryByTestId('day-save')).toBeNull();
    expect(screen.queryByTestId('day-editor')).toBeNull();
    expect(screen.getByTestId('day-read').textContent).toContain('Note: came by bus');
    expect(screen.getByTestId('day-facts').textContent).toContain('App: 09:02–18:10');
    expect(client.attendancePunches).toHaveBeenCalledWith('e1', '2026-12-30');
    fireEvent.click(await screen.findByTestId('day-punches-toggle'));
    expect((await screen.findByTestId('day-punch-0')).textContent).toContain(
      '310 m from the shop\u00a0· Outside the shop\u00a0· Pixel 7',
    );
    fireEvent.click(screen.getByTestId('day-history-toggle'));
    expect((await screen.findByTestId('day-history-0')).textContent).toContain(
      'First marked30\u00a0Dec\u00a02026, 6:00\u00a0pm by Rakesh Sharma',
    );
    fireEvent.click(screen.getByTestId('day-more'));
    expect(screen.queryByTestId('day-more-clear')).toBeNull();
    fireEvent.click(await screen.findByTestId('day-more-month'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonMonth', {
      employeeId: 'e1',
      month: '2026-12',
    });
  });

  it('a login that only views never asks for the history (it needs the mark permission)', async () => {
    route.params = { employeeId: 'e1', date: '2026-12-30' };
    const client = viewer({ attendanceDaily: async () => register() });
    renderScreen(<StaffDayScreen />, { client });
    expect(await screen.findByTestId('day-headline')).toBeTruthy();
    expect(screen.queryByTestId('day-save')).toBeNull();
    expect(client.attendanceHistory).not.toHaveBeenCalled();
  });
});

const ASKED: AttendanceRequestFull = {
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
  approvedCheckIn: null,
  approvedCheckOut: null,
  decisionNote: null,
  decidedAt: null,
  approvedSessions: null,
  nextMorningBefore: null,
};
const askedPage = (items: AttendanceRequestFull[], totalItems = items.length) => ({
  items,
  page: 0,
  size: 50,
  totalItems,
  pending: items.filter((r) => r.status === 'PENDING').length,
});

describe('Approve attendance', () => {
  it('corrects one time and sends every session, so none is lost', async () => {
    route.params = { id: 'a1' };
    const client = owner({
      attendanceRequestsPage: async () => askedPage([ASKED]),
      approveAttendanceRequestWith: async () => ({ ...ASKED, status: 'APPROVED' }),
    });
    renderScreen(<StaffAttendanceApproveScreen />, { client });
    expect((await screen.findByTestId('approve-asked')).textContent).toBe(
      'Asked: 09:00–13:00, 14:00–18:00',
    );
    expect(client.attendanceRequestsPage).toHaveBeenCalledWith({ status: 'PENDING' });
    fireEvent.change(screen.getByTestId('approve-sessions-0-in-input'), {
      target: { value: '0915' },
    });
    fireEvent.change(screen.getByTestId('approve-note-input'), { target: { value: 'ok' } });
    fireEvent.click(screen.getByTestId('approve-save'));
    await waitFor(() =>
      expect(client.approveAttendanceRequestWith).toHaveBeenCalledWith('a1', {
        note: 'ok',
        sessions: [
          { in: '09:15', out: '13:00' },
          { in: '14:00', out: '18:00' },
        ],
      }),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('with nothing changed approves as asked; a wrong time shows under its box; refusal stays', async () => {
    route.params = { id: 'a1' };
    const client = owner({
      attendanceRequestsPage: async () => askedPage([ASKED]),
      approveAttendanceRequestWith: async () => {
        throw new ServerRefusal(
          409,
          'This day was already marked by hand. Change it on the attendance register instead',
        );
      },
    });
    renderScreen(<StaffAttendanceApproveScreen />, { client });
    fireEvent.change(await screen.findByTestId('approve-sessions-1-in-input'), {
      target: { value: '1200' },
    });
    fireEvent.click(screen.getByTestId('approve-save'));
    expect(screen.getByTestId('approve-sessions-1-in-error').textContent).toBe(
      'Must be after the time before it',
    );
    expect(client.approveAttendanceRequestWith).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('approve-sessions-1-in-input'), {
      target: { value: '1400' },
    });
    fireEvent.click(screen.getByTestId('approve-save'));
    await waitFor(() => expect(client.approveAttendanceRequestWith).toHaveBeenCalledWith('a1', {}));
    expect((await screen.findByTestId('approve-save-error')).textContent).toContain(
      'This day was already marked by hand',
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('rejects from More with a note; a request no longer waiting says so', async () => {
    route.params = { id: 'a1' };
    const client = owner({
      attendanceRequestsPage: async () => askedPage([ASKED]),
      rejectAttendanceRequest: async () => ({ ...ASKED, status: 'REJECTED' }),
    });
    const first = renderScreen(<StaffAttendanceApproveScreen />, { client });
    fireEvent.click(await screen.findByTestId('approve-more'));
    fireEvent.click(await screen.findByTestId('approve-more-reject'));
    fireEvent.change(await screen.findByTestId('approve-reject-sheet-note-input'), {
      target: { value: 'Was on leave' },
    });
    fireEvent.click(screen.getByTestId('approve-reject-sheet-confirm'));
    await waitFor(() =>
      expect(client.rejectAttendanceRequest).toHaveBeenCalledWith('a1', 'Was on leave'),
    );
    first.unmount();
    renderScreen(<StaffAttendanceApproveScreen />, { client: owner() });
    expect(await screen.findByTestId('approve-gone')).toBeTruthy();
    expect(screen.queryByTestId('approve-save')).toBeNull();
  });
});

describe('Attendance requests', () => {
  it('lists by status with what was marked, and a waiting one opens the approve screen', async () => {
    const approved: AttendanceRequestFull = {
      ...ASKED,
      id: 'a2',
      sessions: null,
      status: 'APPROVED',
      approvedCheckIn: '09:10',
      approvedCheckOut: '18:00',
      decisionNote: 'Fixed the time',
    };
    const client = owner({
      attendanceRequestsPage: async ({ status }: { status?: string | null }) =>
        status === 'PENDING' ? askedPage([ASKED]) : askedPage([approved], 60),
    });
    renderScreen(<StaffAttendanceRequestsScreen />, { client });
    fireEvent.click(await screen.findByTestId('asked-row-a1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffAttendanceApprove', { id: 'a1' });
    fireEvent.click(screen.getByTestId('asked-filter-APPROVED'));
    const row = await screen.findByTestId('asked-row-a2');
    expect(client.attendanceRequestsPage).toHaveBeenLastCalledWith({
      status: 'APPROVED',
      page: 0,
    });
    expect(row.textContent).toContain('Marked 09:10–18:00');
    expect(row.textContent).toContain('Your note: Fixed the time');
    expect(row.textContent).toContain('Approved');
    // The server says there are 60: the next page is asked for.
    fireEvent.click(screen.getByTestId('asked-show-more'));
    await waitFor(() =>
      expect(client.attendanceRequestsPage).toHaveBeenLastCalledWith({
        status: 'APPROVED',
        page: 1,
      }),
    );
  });
});

const LEAVE: LeaveRequestFull = {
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
  status: 'APPROVED',
  origin: 'SELF_SERVICE',
  leaveYear: '2027',
  createdAt: '2026-12-29T10:00:00Z',
  cancelRequestedAt: null,
  cancelReason: null,
  decisionNote: null,
  decidedAt: null,
  cancelDecisionNote: null,
};
const leavePage = (items: LeaveRequestFull[]) => ({
  items,
  page: { page: 0, size: 50, totalItems: items.length, totalPages: 1 },
});

describe('Leave', () => {
  it('filters by status and cancels an approved leave through a note, saying what happens', async () => {
    const client = owner({
      leaveRequestsPage: async ({ status }: { status?: string | null }) =>
        leavePage(status === 'APPROVED' ? [LEAVE] : []),
      decideLeave: async () => ({ ...LEAVE, status: 'CANCELLED' }),
    });
    renderScreen(<StaffLeaveScreen />, { client });
    expect((await screen.findByTestId('leave-none')).textContent).toBe('No leave is waiting.');
    expect(client.leaveRequestsPage).toHaveBeenCalledWith({
      status: 'PENDING',
      employeeId: undefined,
      page: 0,
    });
    fireEvent.click(screen.getByTestId('leave-filter-APPROVED'));
    const row = await screen.findByTestId('leave-row-l1');
    expect(row.textContent).toContain('Casual\u00a0· 2\u00a0Jan\u00a02027 to 3\u00a0Jan\u00a02027');
    expect(row.textContent).toContain('Reason: Family function');
    fireEvent.click(row);
    // An approved leave can only be cancelled.
    expect(screen.queryByTestId('leave-sheet-approve')).toBeNull();
    fireEvent.click(await screen.findByTestId('leave-sheet-cancel'));
    expect((await screen.findByTestId('leave-decide-sheet')).textContent).toContain(
      'The days go back to the balance',
    );
    fireEvent.change(screen.getByTestId('leave-decide-sheet-note-input'), {
      target: { value: 'Shop closed' },
    });
    fireEvent.click(screen.getByTestId('leave-decide-sheet-confirm'));
    await waitFor(() =>
      expect(client.decideLeave).toHaveBeenCalledWith('l1', 'cancel', 'Shop closed'),
    );
    expect((await screen.findByTestId('leave-done')).textContent).toBe('Leave cancelled');
    fireEvent.click(screen.getByTestId('leave-record'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRecordLeave', undefined);
    fireEvent.click(screen.getByTestId('leave-balances'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffLeaveBalances', undefined);
  });

  it('for one person shows all their leave; a login that only views can decide nothing', async () => {
    route.params = { employeeId: 'e1' };
    const client = viewer({
      leaveRequestsPage: async () => leavePage([{ ...LEAVE, status: 'PENDING' }]),
    });
    renderScreen(<StaffLeaveScreen />, { client });
    fireEvent.click(await screen.findByTestId('leave-row-l1'));
    expect(client.leaveRequestsPage).toHaveBeenCalledWith({
      status: null,
      employeeId: 'e1',
      page: 0,
    });
    expect((await screen.findByTestId('leave-sheet-nothing')).textContent).toBe(
      'Nothing to decide here.',
    );
    expect(screen.queryByTestId('leave-record')).toBeNull();
  });
});

const BALANCES: LeaveBalanceRow[] = [
  {
    employeeId: 'e1',
    code: 'EMP-001',
    name: 'Ravi Kumar',
    leaveYear: '2026-27',
    balances: [
      {
        leaveTypeId: 'lt1',
        leaveTypeName: 'Casual',
        paid: true,
        quota: 6,
        used: 4,
        available: 2,
      },
      {
        leaveTypeId: 'lt3',
        leaveTypeName: 'Unpaid leave',
        paid: false,
        quota: null,
        used: 0,
        available: null,
      },
    ],
  },
];

describe('Leave left', () => {
  it('shows the server balances, another leave year on pick, and shares the Excel file', async () => {
    const client = owner({ leaveBalancesOf: async () => BALANCES });
    const { services } = renderScreen(<StaffLeaveBalancesScreen />, { client });
    const casual = await screen.findByTestId('balances-e1-lt1');
    expect(client.leaveBalancesOf).toHaveBeenCalledWith({ year: null, employeeId: undefined });
    expect(casual.textContent).toContain('Casual');
    expect(casual.textContent).toContain('Paid\u00a0· 4 used of 6');
    expect(casual.textContent).toContain('2 left');
    expect(screen.getByTestId('balances-e1-lt3').textContent).toContain('No limit');
    fireEvent.click(await screen.findByTestId('balances-share'));
    await waitFor(() =>
      expect(services.invoices.shareFile).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('year=2026-27') }),
        'leave-balances-2026-27.xlsx',
        'xlsx',
      ),
    );
    fireEvent.click(screen.getByTestId('balances-year-button'));
    // The sheet is the slowest thing on this screen to draw when the whole suite runs at once.
    fireEvent.click(
      await screen.findByTestId('balances-year-sheet-option-2025-26', {}, { timeout: 4000 }),
    );
    await waitFor(
      () =>
        expect(client.leaveBalancesOf).toHaveBeenLastCalledWith({
          year: '2025-26',
          employeeId: undefined,
        }),
      { timeout: 4000 },
    );
  });

  it('for one person asks for their row only and offers no file', async () => {
    route.params = { employeeId: 'e1' };
    const client = owner({ leaveBalancesOf: async () => BALANCES });
    renderScreen(<StaffLeaveBalancesScreen />, { client });
    expect(await screen.findByTestId('balances-e1')).toBeTruthy();
    expect(client.leaveBalancesOf).toHaveBeenCalledWith({ year: null, employeeId: 'e1' });
    expect(screen.queryByTestId('balances-share')).toBeNull();
  });
});

describe('Today (parity additions)', () => {
  it('says what needs a look under a name, filters Flagged, and opens the day and the month', async () => {
    const flagged = dayRow({
      status: 'PRESENT',
      source: 'MARK',
      markSource: 'BIOMETRIC_APP',
      lateFromBreak: true,
      flags: ['OUTSIDE_SHOP'],
      noPunchYet: false,
    });
    const client = owner({
      attendanceDaily: async () => ({
        date: '2026-12-31',
        locked: false,
        rows: [flagged, dayRow({ employeeId: 'e2', name: 'Asha Devi', noPunchYet: false })],
      }),
      attendanceAppHealth: async () => ({
        alerts: [{ shopId: 's1', rate: 0.05, failed: 2, attempts: 40, raisedAt: null }],
      }),
    });
    renderScreen(<StaffTodayScreen />, { client });
    expect((await screen.findByTestId('today-row-e1-flags')).textContent).toBe(
      'Late from break · Outside the shop · From the app',
    );
    expect(screen.queryByTestId('today-row-e2-flags')).toBeNull();
    expect((await screen.findByTestId('today-health-0')).textContent).toContain(
      '5.0% of app punches in the last hour could not be verified (2 of 40)',
    );
    fireEvent.click(screen.getByTestId('today-filter-FLAGGED'));
    expect(screen.queryByTestId('today-row-e2')).toBeNull();
    fireEvent.click(screen.getByTestId('today-row-e1-open'));
    fireEvent.click(await screen.findByTestId('today-person-day'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffDay', {
      employeeId: 'e1',
      date: '2026-12-31',
    });
    fireEvent.click(screen.getByTestId('today-row-e1-open'));
    fireEvent.click(await screen.findByTestId('today-person-month'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonMonth', {
      employeeId: 'e1',
      month: '2026-12',
    });
    fireEvent.click(screen.getByTestId('today-register'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRegister', undefined);
  });
});

describe('Requests (parity additions)', () => {
  it('opens the approve screen to correct the times, and More leads to leave and history', async () => {
    const client = owner({
      attendanceRequests: async () => ({
        items: [ASKED],
        page: 0,
        size: 50,
        totalItems: 1,
        pending: 1,
      }),
    });
    renderScreen(<StaffRequestsScreen />, { client });
    fireEvent.click(await screen.findByTestId('request-a1-times'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffAttendanceApprove', { id: 'a1' });
    fireEvent.click(screen.getByTestId('requests-more'));
    fireEvent.click(await screen.findByTestId('requests-more-leave'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffLeave', undefined);
    fireEvent.click(screen.getByTestId('requests-more'));
    fireEvent.click(await screen.findByTestId('requests-more-balances'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffLeaveBalances', undefined);
    fireEvent.click(screen.getByTestId('requests-more'));
    fireEvent.click(await screen.findByTestId('requests-more-asked'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffAttendanceRequests');
    fireEvent.click(screen.getByTestId('requests-more'));
    fireEvent.click(await screen.findByTestId('requests-record-leave'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRecordLeave', undefined);
  });
});
