/**
 * wave 5: live contract test for the Staff (HR) screens. Builds every request with the app's own
 * code (`shopClient`, `employeeForm`, `today`, `staffAccess`) and sends it to a real
 * inventory-api, so a field name, path or shape the server does not take fails here rather than
 * on a phone. Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveStock`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run --no-file-parallelism src/contract
 *
 * One file at a time: a sign-in ends the user's other session, so two contract files signing in
 * as the same owner at once break each other's tokens. Needs the people and the finalised November month from `shop-test/seed_wave5.py`. It writes to
 * that shop (marks, a leave it then cancels, a payment it then undoes, an advance, a holiday it
 * then removes, a person it then marks as left): point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import { approvalItems } from '../features/staff/approvals';
import {
  employeeCreateBody,
  employeeEditBody,
  emptyEmployeeForm,
  formOf,
} from '../features/staff/employeeForm';
import { lineActions } from '../features/staff/payroll';
import { loadRequests } from '../features/staff/requestsLoad';
import { STAFF_AREAS, staffGate, type StaffGate } from '../features/staff/staffAccess';
import { markBody, registerRows } from '../features/staff/today';
import { todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

async function refusal(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (error) {
    if (isServerRefusal(error)) return { status: error.status, message: error.message };
    throw error;
  }
  throw new Error('expected a refusal');
}

live('inventory-api takes the HR requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

  async function signIn(): Promise<StaffGate> {
    if (!token) {
      const login = await client.login({
        email: process.env.SHOP_CONTRACT_EMAIL ?? '',
        password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
      });
      token = login.accessToken;
    }
    return staffGate(await client.shopAccess());
  }

  it('access: the owner holds every HR permission and sees every Staff area', async () => {
    const gate = await signIn();
    expect(STAFF_AREAS.filter((a) => gate.sees(a))).toEqual(STAFF_AREAS);
    const ent = await client.planEntitlements();
    expect(['OFF', 'LOG_ONLY', 'ENFORCE']).toContain(ent.enforcement);
    expect(Array.isArray(ent.features)).toBe(true);
  });

  it('people: list, read, edit with the whole record (hours and pay kept), add and mark as left', async () => {
    const gate = await signIn();
    const page = await client.employees({ status: 'ACTIVE', size: 100 });
    const ravi = page.items.find((e) => e.name.startsWith('Ravi'));
    expect(ravi).toBeTruthy();
    const stored = await client.employee(ravi?.id ?? '');
    expect(stored.revision).not.toBeNull();
    const saved = await client.updateEmployee(
      stored.id,
      employeeEditBody(
        stored,
        { ...formOf(stored), designation: 'Cashier' },
        gate.can('VIEW_SALARIES'),
      ),
    );
    expect(saved.revision).toBe((stored.revision ?? 0) + 1);
    expect(saved.salaryAmount).toBe(stored.salaryAmount);
    expect(saved.paymentMethod).toBe(stored.paymentMethod);
    // The old revision is now stale: the server refuses rather than overwriting.
    const stale = await refusal(
      client.updateEmployee(stored.id, employeeEditBody(stored, formOf(stored), true)),
    );
    expect(stale.status).toBe(409);

    const made = await client.createEmployee(
      employeeCreateBody({
        ...emptyEmployeeForm('2026-12-01'),
        name: `Contract Temp ${Date.now().toString(36)}`,
      }),
    );
    expect(made.code).toMatch(/^EMP-/);
    const left = await client.exitEmployee(made.id, '2026-12-01');
    expect(left.status).toBe('EXITED');
  });

  it('today: one-row save with the row sent back whole, clear, and mark-all present', async () => {
    await signIn();
    const day = await client.attendanceDaily();
    expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const row = registerRows(day.rows).find((r) => r.name.startsWith('Meena'));
    expect(row).toBeTruthy();
    if (!row) return;
    const [half] = await client.saveAttendance([markBody(row, 'HALF_DAY')]);
    expect(half.status).toBe('HALF_DAY');
    const [cleared] = await client.saveAttendance([markBody(half, 'UNMARKED')]);
    expect(cleared.status).toBe('UNMARKED');
    const marked = await client.markUnmarkedPresent({
      dates: [day.date],
      employeeIds: [row.employeeId],
    });
    expect(marked.marked).toBe(1);
    const again = await client.markUnmarkedPresent({
      dates: [day.date],
      employeeIds: [row.employeeId],
    });
    expect(again.marked).toBe(0);
  });

  it('requests: every list the owner may decide loads, and leave is previewed, recorded, cancelled', async () => {
    const gate = await signIn();
    const loaded = await loadRequests(client, gate);
    expect(loaded.error).toBeNull();
    expect(Array.isArray(approvalItems(loaded.lists))).toBe(true);
    expect(loaded.waiting).toBeGreaterThanOrEqual(0);

    const types = await client.leaveTypes();
    const casual = types.find((lt) => lt.systemDefault === 'CASUAL');
    const people = await client.employees({ status: 'ACTIVE', size: 100 });
    const ravi = people.items.find((e) => e.name.startsWith('Ravi'));
    if (!casual || !ravi) throw new Error('run seed_wave5.py first');
    const preview = await client.previewLeave({
      employeeId: ravi.id,
      leaveTypeId: casual.id,
      from: '2027-02-02',
      to: '2027-02-02',
      halfDay: true,
    });
    expect(preview.days).toBe(0.5);
    expect(typeof preview.blocked).toBe('boolean');
    const leave = await client.recordLeave({
      employeeId: ravi.id,
      leaveTypeId: casual.id,
      fromDate: '2027-02-02',
      toDate: '2027-02-02',
      halfDay: true,
      reason: 'contract test',
    });
    expect(leave.status).toBe('APPROVED');
    const twice = await refusal(
      client.recordLeave({
        employeeId: ravi.id,
        leaveTypeId: casual.id,
        fromDate: '2027-02-02',
        toDate: '2027-02-02',
        halfDay: true,
      }),
    );
    expect(twice).toEqual({ status: 409, message: 'This leave overlaps another leave request' });
    const cancelled = await client.decideLeave(leave.id, 'cancel', 'contract test');
    expect(cancelled.status).toBe('CANCELLED');
    const balances = await client.leaveBalances(ravi.id);
    expect(balances[0]?.balances.length).toBeGreaterThan(0);
  });

  it('salaries: pay one person (a retry pays nobody twice), payslip PDF, undo; finalise refusal word for word', async () => {
    const gate = await signIn();
    const runs = await client.payrollRuns();
    const nov = runs.find((r) => r.period === '2026-11');
    if (!nov) throw new Error('run seed_wave5.py first');
    const run = await client.payrollRun(nov.id);
    expect(run.status).toBe('FINALISED');
    const line = run.lines?.find((l) => l.paymentStatus === 'PENDING');
    if (!line) throw new Error('no unpaid line in November');
    expect(lineActions(run, line, gate).pay).toBe(true);
    const body = { lineIds: [line.id], date: run.toDate, method: 'CASH' as const, reference: null };
    const paid = await client.paySalaries(run.id, body);
    expect(paid.lines).toEqual([{ lineId: line.id, status: 'PAID', error: null }]);
    const retry = await client.paySalaries(run.id, body);
    expect(retry.paid).toBe(0);
    expect(retry.lines[0].status).toBe('ALREADY_PAID');

    const pdf = client.payslipPdf(run.id, line.id);
    const res = await fetch(pdf.url, { headers: pdf.headers });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');

    const undone = await client.undoSalaryPayment(run.id, line.id, 'contract test');
    expect(undone.paymentStatus).toBe('PENDING');

    // The earliest payment date is the run's first day (the web wrongly uses the 1st).
    const early = await refusal(client.paySalaries(run.id, { ...body, date: '2026-10-31' }));
    expect(early.status).toBe(400);
    expect(early.message).toBe(`The payment date cannot be before ${run.fromDate}`);
  });

  it('salaries: the current month starts as a draft, and finalising it early is refused in the server words', async () => {
    await signIn();
    const settings = await client.hrSettings();
    const current = settings.currentSalaryPeriod ?? '';
    const run = await client.startPayrollRun(current);
    expect(run.period).toBe(current);
    if (run.status !== 'DRAFT') return;
    const refused = await refusal(client.finalisePayrollRun(run.id));
    if (run.toDate >= todayIst()) {
      expect(refused.status).toBe(400);
      expect(refused.message).toMatch(
        /^This salary month ends on .+\. You can finalise it from .+\.$/,
      );
    } else {
      expect([409, 422]).toContain(refused.status);
    }
  });

  it('advances: give one, and the list shows the server recovered and owed', async () => {
    await signIn();
    const people = await client.employees({ status: 'ACTIVE', size: 100 });
    const asha = people.items.find((e) => e.name.startsWith('Asha'));
    if (!asha) throw new Error('run seed_wave5.py first');
    const given = await client.giveAdvance({
      employeeId: asha.id,
      date: todayIst(),
      amount: 100,
      monthlyDeduction: 100,
      paidBy: 'UPI',
      note: 'contract test',
    });
    expect(given.outstanding).toBe(100);
    const list = await client.advances();
    expect(list.some((a) => a.id === given.id)).toBe(true);
    const tooBig = await refusal(
      client.giveAdvance({
        employeeId: asha.id,
        date: todayIst(),
        amount: 100,
        monthlyDeduction: 200,
        paidBy: 'CASH',
      }),
    );
    expect(tooBig.message).toBe('The monthly deduction cannot be more than the advance');
  });

  it('notices: list and recipients load; sending with nobody on the Team app is refused word for word', async () => {
    await signIn();
    const page = await client.notices();
    expect(Array.isArray(page.items)).toBe(true);
    const recipients = await client.noticeRecipients();
    if (recipients.length === 0) {
      const refused = await refusal(
        client.sendNotice({
          title: 'Hello',
          body: 'Contract',
          important: false,
          audience: 'EVERYONE',
        }),
      );
      expect(refused.message).toBe('Nobody in your shop uses the Stockkart Team app yet');
    }
  });

  it('settings: holiday add, duplicate refused, change, remove; leave type saved whole', async () => {
    await signIn();
    const settings = await client.hrSettings();
    expect(Array.isArray(settings.shifts)).toBe(true);
    for (const h of await client.holidays(2027)) {
      if (h.name.startsWith('Contract')) await client.deleteHoliday(h.id);
    }
    const added = await client.addHoliday({ date: '2027-03-03', name: 'Contract Day' });
    const dup = await refusal(client.addHoliday({ date: '2027-03-03', name: 'Contract Again' }));
    expect(dup).toEqual({ status: 409, message: 'This date is already a holiday' });
    const changed = await client.updateHoliday(added.id, {
      date: '2027-03-04',
      name: 'Contract Day 2',
    });
    expect(changed.date).toBe('2027-03-04');
    await client.deleteHoliday(added.id);
    expect((await client.holidays(2027)).some((h) => h.id === added.id)).toBe(false);

    const [first] = await client.leaveTypes();
    const kept = await client.updateLeaveType(first.id, {
      name: first.name,
      paid: first.paid !== false,
      yearlyQuotaDays: first.yearlyQuotaDays,
      maxConsecutiveDays: first.maxConsecutiveDays,
      joinRule: null,
      active: true,
    });
    expect(kept.joinRule).toBe(first.joinRule);
    expect(kept.maxConsecutiveDays).toBe(first.maxConsecutiveDays);
  });
});
