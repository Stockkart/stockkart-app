/**
 * Parity (staff, attendance): live contract test. Builds every request with the app's own code
 * (`staffAttendanceCalls`, `register`, `dayEdit`, `requestTimes`, `leaveView`) and sends it to a
 * real inventory-api. Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveStaff`):
 *
 *   /home/imfali/shop-test/par-staff/contract.sh src/contract/liveStaffAttendance.contract.test.ts
 *
 * One file at a time (a sign-in ends the user's other session). Needs the people of
 * `shop-test/seed_wave5.py` and the worker login of `shop-test/seed_par_staff_attendance.py`
 * (`asha.worker@…`, linked to "Asha Devi"): a worker's attendance request can only be made by a
 * worker, so that one fixture is posted with a plain fetch as that login; everything the shop app
 * sends is built by the app. Without the worker login that case is skipped. It writes to the shop
 * and puts back what the API lets it: the day it edits is restored, the leave it records is
 * cancelled; the punches of the request it approves stay (the API has no way to remove them).
 */
import { describe, expect, it } from 'vitest';

import type { AttendanceRow } from '../api/contracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import {
  canEditDay,
  draftOf,
  historyLines,
  punchLines,
  saveBody,
  sessionsProblem,
  toSaveStatus,
  type DayDraft,
} from '../features/staff/attendance/dayEdit';
import {
  balanceLeft,
  balanceLine,
  balancesFileName,
  leaveActions,
  leaveLine,
  leaveYears,
} from '../features/staff/attendance/leaveView';
import {
  calendarWeeks,
  cellMark,
  markUnmarkedBody,
  monthStats,
  rederiveText,
  registerCounts,
  registerFileName,
  totalsLines,
} from '../features/staff/attendance/register';
import {
  approveBody,
  approveProblem,
  askedSessions,
  latestMinute,
  markedLine,
  requestTimesLine,
} from '../features/staff/attendance/requestTimes';
import { daySources, registerRows } from '../features/staff/today';
import { addDays } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;
const WORKER_EMAIL = process.env.SHOP_CONTRACT_WORKER_EMAIL ?? 'asha.worker@stockkart.test';
const WORKER_PASSWORD = process.env.SHOP_CONTRACT_WORKER_PASSWORD ?? 'Staff#Demo2026';
/** The person the worker login is linked to. */
const PERSON = 'Asha';

async function refusal(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (error) {
    if (isServerRefusal(error)) return { status: error.status, message: error.message };
    throw error;
  }
  throw new Error('expected a refusal');
}

const at = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

live('inventory-api takes the attendance requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

  async function signIn(): Promise<void> {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  /** The person's row of the server's today. */
  async function todayRow(): Promise<{ date: string; locked: boolean; row: AttendanceRow }> {
    const day = await client.attendanceDaily();
    const row = registerRows(day.rows).find((r) => r.name.startsWith(PERSON));
    if (!row) throw new Error(`${PERSON} is not in the daily register: run seed_wave5.py`);
    return { date: day.date, locked: day.locked, row };
  }

  it('month register: people × days with the server totals, and one person alone', async () => {
    await signIn();
    const { date } = await todayRow();
    const month = date.slice(0, 7);
    const register = await client.attendanceMonth(month);
    expect(register.period).toBe(month);
    expect(typeof register.locked).toBe('boolean');
    expect(register.dates[0]).toBe(`${month}-01`);
    expect(register.rows.length).toBeGreaterThan(0);
    for (const row of register.rows) {
      expect(row.cells).toHaveLength(register.dates.length);
      expect(typeof row.markReasonRequired).toBe('boolean');
      for (const key of [
        'present',
        'halfDays',
        'absent',
        'leave',
        'weekOff',
        'holiday',
        'unmarked',
        'lateDays',
        'lateFromBreakDays',
        'workedMinutes',
        'overtimeMinutes',
      ] as const) {
        expect(typeof row.totals[key]).toBe('number');
      }
      expect(totalsLines(row.totals).days).toContain('Present');
      expect(monthStats(row.totals).length).toBeGreaterThanOrEqual(9);
      // Every cell the server sends has a mark the calendar can draw.
      for (const cell of row.cells) expect(cellMark(cell).word).not.toBe('');
    }
    expect(registerCounts(register.rows).ALL).toBe(register.rows.length);
    // Days after today are flagged, so nothing in the future is sent to be marked.
    const body = markUnmarkedBody(register.dates, register.rows);
    for (const d of body?.dates ?? []) expect(d <= date).toBe(true);

    const person = register.rows.find((r) => r.name.startsWith(PERSON));
    expect(person).toBeTruthy();
    const one = await client.attendanceMonth(month, person?.employeeId);
    expect(one.rows.map((r) => r.employeeId)).toEqual([person?.employeeId]);
    const weeks = calendarWeeks(month, one.dates, one.rows[0].cells);
    expect(weeks.flat().filter((d) => d?.cell).length).toBe(one.dates.length);

    const bad = await refusal(client.attendanceMonth('2026-13'));
    expect(bad.status).toBe(400);
  });

  it('month export and leave balances export: the server sends an Excel file', async () => {
    await signIn();
    const { date } = await todayRow();
    for (const file of [
      client.attendanceMonthFile(date.slice(0, 7)),
      client.leaveBalancesFile(null),
    ]) {
      const answer = await fetch(file.url, { headers: file.headers });
      expect(answer.status).toBe(200);
      expect(answer.headers.get('content-type')).toContain('spreadsheetml');
      const bytes = new Uint8Array(await answer.arrayBuffer());
      // An .xlsx is a zip: "PK".
      expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
    }
    expect(registerFileName(date.slice(0, 7))).toMatch(/^attendance-\d{4}-\d{2}\.xlsx$/);
  });

  it('day editor: several sessions saved whole, a wrong order refused, the day put back', async () => {
    await signIn();
    const { locked, row } = await todayRow();
    expect(canEditDay(row, locked)).toBe(true);
    const before = draftOf(row);
    const draft: DayDraft = {
      status: 'PRESENT',
      sessions: [
        { in: '9:05', out: '13:00' },
        { in: '14:00', out: '18:10' },
      ],
      note: 'contract test',
    };
    expect(
      sessionsProblem(draft.sessions, { nextMorningBefore: row.nextMorningBefore }),
    ).toBeNull();
    const reason = row.markReasonRequired
      ? { reason: 'OTHER' as const, reasonText: 'contract test' }
      : null;
    const [saved] = await client.saveAttendance([saveBody(row, draft, 'PRESENT', reason)]);
    expect(saved.status === 'PRESENT' || saved.halfDayLeave).toBe(true);
    expect(saved.source).toBe('MARK');
    expect(saved.markSource).toBe('MANUAL');
    expect(saved.sessions).toEqual([
      { in: '09:05', out: '13:00' },
      { in: '14:00', out: '18:10' },
    ]);
    expect(saved.note).toBe('contract test');
    expect(typeof saved.workedMinutes).toBe('number');
    expect(daySources(saved)).toContain('HAND');

    // What the phone refuses before sending, the server refuses too (word for word on screen).
    const wrong: DayDraft = {
      ...draft,
      sessions: [
        { in: '09:00', out: '13:00' },
        { in: '12:30', out: '18:00' },
      ],
    };
    expect(sessionsProblem(wrong.sessions)).not.toBeNull();
    const refused = await refusal(
      client.saveAttendance([saveBody(saved, wrong, 'PRESENT', reason)]),
    );
    expect(refused.status).toBe(400);
    expect(refused.message).toContain('Each time must be after the one before');

    // A lone check-out goes as the single pair.
    const outOnly: DayDraft = { status: 'PRESENT', sessions: [{ in: '', out: '18:00' }], note: '' };
    const [pair] = await client.saveAttendance([saveBody(saved, outOnly, 'PRESENT', reason)]);
    expect(pair.outTime).toBe('18:00');
    expect(pair.note).toBeNull();

    // The history and the punches of the day read (MARK_ATTENDANCE / VIEW_ATTENDANCE).
    const history = await client.attendanceHistory(row.employeeId, row.date);
    expect(history.employeeId).toBe(row.employeeId);
    expect(history.status).toBe('PRESENT');
    expect(Array.isArray(history.events)).toBe(true);
    expect(historyLines(history).length).toBeGreaterThan(0);
    const punches = await client.attendancePunches(row.employeeId, row.date);
    expect(Array.isArray(punches)).toBe(true);
    for (const punch of punches) expect(punchLines(punch).label).not.toBe('');

    // Put the day back: the mark it had, or no mark.
    // A day worked out from punches is cleared instead: the server works it out again.
    const wasHand = daySources(row).includes('HAND');
    const status = wasHand ? toSaveStatus(before.status) : null;
    const [restored] = await client.saveAttendance([
      saveBody(pair, before, status ?? 'UNMARKED', reason),
    ]);
    if (wasHand) expect(restored.status).toBe(row.status);
    else expect(restored.markSource).not.toBe('MANUAL');
  });

  it('work the days out again: counts for the open month; a finalised month is refused', async () => {
    await signIn();
    const { date } = await todayRow();
    const month = date.slice(0, 7);
    const result = await client.rederiveAttendance(month);
    expect(result.period).toBe(month);
    expect(result.from <= result.to).toBe(true);
    for (const key of ['updated', 'unchanged', 'handMarked', 'skipped'] as const) {
      expect(typeof result[key]).toBe('number');
    }
    expect(rederiveText(result)).not.toBe('');
    // November is finalised by seed_wave5.py: if it still is, the server says so in plain words.
    const november = await client.attendanceMonth('2026-11');
    if (november.locked) {
      const refused = await refusal(client.rederiveAttendance('2026-11'));
      expect(refused.status).toBe(409);
      expect(refused.message).toContain('finalised');
    }
  });

  it('app health: the alerts list reads for the owner', async () => {
    await signIn();
    const health = await client.attendanceAppHealth();
    expect(Array.isArray(health.alerts)).toBe(true);
  });

  it('attendance requests: every status lists; approve with corrected times keeps every session', async (ctx) => {
    await signIn();
    const all = await client.attendanceRequestsPage({});
    expect(Array.isArray(all.items)).toBe(true);
    expect(typeof all.pending).toBe('number');
    expect(typeof all.totalItems).toBe('number');
    for (const status of ['PENDING', 'APPROVED', 'REJECTED'] as const) {
      const page = await client.attendanceRequestsPage({ status });
      expect(page.items.every((r) => r.status === status)).toBe(true);
      for (const r of page.items) expect(requestTimesLine(r)).not.toBe('');
    }

    // The fixture: the worker asks for today, with two sessions that are already over.
    const { date, row } = await todayRow();
    const now = latestMinute(date) ?? 0;
    const login = await fetch(`${URL_}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: WORKER_EMAIL, password: WORKER_PASSWORD }),
    });
    if (login.status !== 200 || now < 40) {
      // No worker login on this stack (run seed_par_staff_attendance.py), or just past midnight.
      ctx.skip();
      return;
    }
    const workerToken = ((await login.json()) as { data: { accessToken: string } }).data
      .accessToken;
    const asked = [
      { in: at(now - 30), out: at(now - 22) },
      { in: at(now - 15), out: at(now - 6) },
    ];
    const made = await fetch(`${URL_}/hr/worker/attendance-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workerToken}` },
      body: JSON.stringify({ date, sessions: asked, reason: 'FORGOT', note: 'contract test' }),
    });
    expect(made.status).toBe(200);
    const id = ((await made.json()) as { data: { id: string } }).data.id;

    // A day marked by hand is not changed by an approval: clear a hand mark first, put it back after.
    const hand = daySources(row).includes('HAND');
    const reason = row.markReasonRequired
      ? { reason: 'OTHER' as const, reasonText: 'contract test' }
      : null;
    if (hand) await client.saveAttendance([saveBody(row, draftOf(row), 'UNMARKED', reason)]);

    const waiting = (await client.attendanceRequestsPage({ status: 'PENDING' })).items.find(
      (r) => r.id === id,
    );
    expect(waiting).toBeTruthy();
    if (!waiting) return;
    expect(waiting.sessions).toEqual(asked);
    expect(waiting.employeeId).toBe(row.employeeId);
    expect('nextMorningBefore' in waiting).toBe(true);

    // Correct the first check-in by a minute; both sessions go back to the server.
    const corrected = askedSessions(waiting).map((s, i) =>
      i === 0 ? { ...s, in: at(now - 29) } : s,
    );
    expect(approveProblem(waiting, corrected)).toBeNull();
    const body = approveBody(waiting, corrected, 'Corrected by a minute');
    expect(body.sessions).toHaveLength(2);
    const approved = await client.approveAttendanceRequestWith(id, body);
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvedSessions).toEqual([
      { in: at(now - 29), out: at(now - 22) },
      { in: at(now - 15), out: at(now - 6) },
    ]);
    expect(approved.decisionNote).toBe('Corrected by a minute');
    expect(markedLine(approved)).toContain(at(now - 29));

    // A second decision is refused in plain words.
    const again = await refusal(client.approveAttendanceRequestWith(id, {}));
    expect(again.status).toBe(409);
    expect(again.message).toContain('already handled');
    // A time later than now is refused by the phone and by the server.
    expect(
      approveProblem(waiting, [{ in: at(now - 5), out: at(Math.min(now + 30, 1439)) }])?.message,
    ).toContain('later than now');

    // The day now comes from the approved request, with punches the day screen lists.
    const after = await todayRow();
    expect(after.row.markSource).toBe('REQUEST');
    expect(daySources(after.row)).toContain('APP');
    const punches = await client.attendancePunches(row.employeeId, date);
    expect(punches.filter((p) => p.source === 'REQUEST').length).toBeGreaterThanOrEqual(4);
    expect(punches.every((p) => p.direction === 'IN' || p.direction === 'OUT')).toBe(true);

    if (hand) {
      const status = toSaveStatus(draftOf(row).status) ?? 'PRESENT';
      const [back] = await client.saveAttendance([saveBody(row, draftOf(row), status, reason)]);
      expect(back.markSource).toBe('MANUAL');
    }
  });

  it('leave: lists by status and person, balances per year, and cancelling an approved leave', async () => {
    await signIn();
    const { date, row } = await todayRow();
    const all = await client.leaveRequestsPage({});
    expect(Array.isArray(all.items)).toBe(true);
    expect(typeof all.page.totalItems).toBe('number');
    for (const status of [
      'PENDING',
      'CANCEL_REQUESTED',
      'APPROVED',
      'REJECTED',
      'CANCELLED',
    ] as const) {
      const page = await client.leaveRequestsPage({ status });
      expect(page.items.every((l) => l.status === status)).toBe(true);
      for (const l of page.items) expect(leaveLine(l)).not.toBe('');
    }

    const balances = await client.leaveBalancesOf({});
    expect(balances.length).toBeGreaterThan(0);
    const year = balances[0].leaveYear;
    expect(leaveYears(year)[0]).toBe(year);
    expect(balancesFileName(year)).toBe(`leave-balances-${year}.xlsx`);
    for (const b of balances[0].balances) {
      expect(balanceLeft(b)).not.toBe('');
      expect(balanceLine(b)).not.toBe('');
    }
    const lastYear = await client.leaveBalancesOf({ year: leaveYears(year)[1] });
    expect(lastYear.every((r) => r.leaveYear === leaveYears(year)[1])).toBe(true);
    const mine = await client.leaveBalancesOf({ employeeId: row.employeeId });
    expect(mine.map((r) => r.employeeId)).toEqual([row.employeeId]);
    const badYear = await refusal(client.leaveBalancesOf({ year: 'next' }));
    expect(badYear.status).toBe(400);

    // Record a half day three weeks out, find it in the person's approved leave, cancel it.
    const types = (await client.leaveTypes()).filter((lt) => lt.active !== false);
    const unpaid = types.find((lt) => lt.paid === false) ?? types[0];
    // A day that is not a working day is refused, so the next one is tried.
    let recorded = null;
    for (const ahead of [21, 22, 23]) {
      const on = addDays(date, ahead);
      const stale = (
        await client.leaveRequestsPage({ status: 'APPROVED', employeeId: row.employeeId })
      ).items.filter((l) => l.fromDate === on);
      for (const l of stale) await client.decideLeave(l.id, 'cancel', 'contract test');
      try {
        recorded = await client.recordLeave({
          employeeId: row.employeeId,
          leaveTypeId: unpaid.id,
          fromDate: on,
          toDate: on,
          halfDay: true,
          reason: 'contract test',
        });
        break;
      } catch (error) {
        if (!isServerRefusal(error)) throw error;
      }
    }
    expect(recorded).toBeTruthy();
    if (!recorded) return;
    const recordedId = recorded.id;
    const listed = (
      await client.leaveRequestsPage({ status: 'APPROVED', employeeId: row.employeeId })
    ).items.find((l) => l.id === recordedId);
    expect(listed).toBeTruthy();
    if (!listed) return;
    expect(listed.origin).toBe('RECORDED');
    expect(leaveActions(listed, { decide: true, cancel: true })).toEqual(['cancel']);
    const cancelled = await client.decideLeave(listed.id, 'cancel', 'contract test');
    expect(cancelled.status).toBe('CANCELLED');
    const done = (
      await client.leaveRequestsPage({ status: 'CANCELLED', employeeId: row.employeeId })
    ).items.find((l) => l.id === recordedId);
    expect(done?.decisionNote).toBe('contract test');
    expect(leaveActions(cancelled, { decide: true, cancel: true })).toEqual([]);
  });
});
