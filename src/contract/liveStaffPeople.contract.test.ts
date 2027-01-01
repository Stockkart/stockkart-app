/**
 * Parity (staff, people): live contract test for the people screens. Builds every request with
 * the app's own code (`staffPeopleCalls`, `employeeForm`, `people/hours|pay|payment`) and sends it
 * to a real inventory-api, so a field name, path or shape the server does not take fails here
 * rather than on a phone. Skipped unless `SHOP_CONTRACT_URL` is set (same variables as
 * `liveStaff`). One file at a time: a sign-in ends the user's other session.
 *
 * It adds one person ("Contract People …"), changes their hours, payment, PF, pay, shift, login
 * and pairing code, and marks them as left at the end, so the shop stays as it was apart from
 * that one person who has left. Point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import {
  employeeCreateBody,
  employeePatchBody,
  emptyEmployeeForm,
} from '../features/staff/employeeForm';
import { payslipMonths } from '../features/staff/people/history';
import {
  ownHoursOf,
  ownHoursPatch,
  shiftChangeBody,
  shiftOptions,
  todayHoursLine,
} from '../features/staff/people/hours';
import { loginsFor } from '../features/staff/people/logins';
import { groupedCode, secondsLeft } from '../features/staff/people/pairing';
import {
  payChangeBody,
  payChangeProblems,
  payChangeStart,
  revisionsNewestFirst,
} from '../features/staff/people/pay';
import { paymentPatch, statutoryPatch } from '../features/staff/people/payment';
import { addPeriod } from '../features/staff/payroll';
import { todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;
const STAFF_EMAIL = process.env.SHOP_CONTRACT_STAFF_EMAIL ?? 'ravi.staff@stockkart.test';
const STAFF_PASSWORD = process.env.SHOP_CONTRACT_STAFF_PASSWORD ?? 'Staff#Demo2026';

async function refusal(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (error) {
    if (isServerRefusal(error)) return { status: error.status, message: error.message };
    throw error;
  }
  throw new Error('expected a refusal');
}

live('inventory-api takes the people requests the app builds', () => {
  let token: string | null = null;
  let ended = 0;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => {
      ended += 1;
    },
  });
  let personId = '';

  async function signIn(): Promise<void> {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  it('the list takes the designation and app filters, and names the designations in use', async () => {
    await signIn();
    const everyone = await client.peopleList({ status: 'ACTIVE', size: 50 });
    expect(everyone.page.totalItems).toBeGreaterThan(0);
    const designations = await client.employeeDesignations();
    expect(Array.isArray(designations)).toBe(true);
    if (designations.length > 0) {
      const some = await client.peopleList({ status: 'ACTIVE', designation: designations[0] });
      expect(some.items.length).toBeGreaterThan(0);
      expect(some.items.every((e) => e.designation === designations[0])).toBe(true);
    }
    const paired = await client.peopleList({ status: 'ACTIVE', paired: true });
    expect(paired.items.every((e) => e.appPaired === true)).toBe(true);
    const notPaired = await client.peopleList({ status: 'ACTIVE', paired: false });
    expect(notPaired.items.every((e) => e.appPaired === false)).toBe(true);
    expect(paired.page.totalItems + notPaired.page.totalItems).toBe(everyone.page.totalItems);
  });

  it('settings carry the hours, break, shifts and split the people screens read', async () => {
    await signIn();
    const settings = await client.peopleSettings();
    expect(settings.workStart).toMatch(/^\d{2}:\d{2}$/);
    expect(Array.isArray(settings.shifts ?? [])).toBe(true);
    expect('salaryStructure' in settings).toBe(true);
    expect('breakStart' in settings).toBe(true);
    expect(shiftOptions(settings).at(-1)?.id).toBe('');
  });

  it('a new person takes the first pay; the detail carries pay changes and today’s hours', async () => {
    await signIn();
    const created = await client.createEmployee(
      employeeCreateBody(
        {
          ...emptyEmployeeForm(todayIst()),
          name: `Contract People ${Date.now().toString(36)}`,
          designation: 'Helper',
        },
        { payType: 'MONTHLY', salaryAmount: '12000.50' },
        true,
      ),
    );
    personId = created.id;
    const full = await client.employeeFull(personId);
    expect(full.salaryRevisions).toEqual([
      expect.objectContaining({ payType: 'MONTHLY', amount: 12000.5, structure: null }),
    ]);
    expect(full.salaryRevisions?.[0].effectiveFrom).toBe(todayIst().slice(0, 7));
    expect(full.hoursSource).toBe('SHOP');
    expect(full.payHidden).toBe(false);
    expect(todayHoursLine(full, await client.peopleSettings())).toContain('Shop hours');
  });

  it('own hours and break: the save changes only them; the server refuses a bad break in words', async () => {
    await signIn();
    const stored = await client.employeeFull(personId);
    const hours = {
      ...ownHoursOf(stored),
      workStart: '10:00',
      workEnd: '18:00',
      breakStart: '13:30',
      breakMinutes: '30',
      breakBufferMinutes: '5',
    };
    await client.updateEmployee(personId, employeePatchBody(stored, ownHoursPatch(hours), true));
    const after = await client.employeeFull(personId);
    expect(after).toMatchObject({
      workStart: '10:00',
      workEnd: '18:00',
      breakStart: '13:30',
      breakMinutes: 30,
      breakBufferMinutes: 5,
      hoursSource: 'OWN',
      name: stored.name,
      designation: 'Helper',
    });
    expect(after.salaryRevisions).toEqual(stored.salaryRevisions);
    const stale = await refusal(
      client.updateEmployee(personId, employeePatchBody(stored, ownHoursPatch(hours), true)),
    );
    expect(stale.status).toBe(409);
    const bad = await refusal(
      client.updateEmployee(
        personId,
        employeePatchBody(after, { breakMinutes: 500, breakStart: '13:30' }, true),
      ),
    );
    expect(bad.status).toBe(400);
    expect(bad.message).toContain('break');
  });

  it('paid by and PF: each save keeps the other and the hours', async () => {
    await signIn();
    let stored = await client.employeeFull(personId);
    await client.updateEmployee(
      personId,
      employeePatchBody(
        stored,
        paymentPatch({ method: 'BANK', account: '123456789012', ifsc: 'sbin0001234', upi: '' }),
        true,
      ),
    );
    stored = await client.employeeFull(personId);
    expect(stored).toMatchObject({
      paymentMethod: 'BANK',
      bankAccountNumber: '123456789012',
      ifsc: 'SBIN0001234',
      upiId: null,
      workStart: '10:00',
    });
    await client.updateEmployee(
      personId,
      employeePatchBody(
        stored,
        statutoryPatch({
          uan: '1002 0030 0400',
          esiNumber: '',
          inPf: true,
          inEsi: false,
          paysPt: true,
        }),
        true,
      ),
    );
    stored = await client.employeeFull(personId);
    expect(stored.statutory).toEqual({
      pfOptOut: false,
      esiOptOut: true,
      ptExempt: false,
      uan: '100200300400',
      esiNumber: null,
    });
    expect(stored.paymentMethod).toBe('BANK');
    expect(stored.bankAccountNumber).toBe('123456789012');
    const masked = (await client.peopleList({ q: stored.name, status: 'ACTIVE' })).items[0];
    // the list masks the account: a list row must never be the base of an edit
    expect(masked.bankAccountNumber).not.toBe('123456789012');
    const wrong = await refusal(
      client.updateEmployee(
        personId,
        employeePatchBody(stored, { paymentMethod: 'UPI', upiId: null }, true),
      ),
    );
    expect(wrong).toEqual({ status: 400, message: 'UPI payment needs the UPI ID' });
  });

  it('a pay change with an own split starts in its month; the same month again replaces it', async () => {
    await signIn();
    const settings = await client.hrSettings();
    const stored = await client.employeeFull(personId);
    const next = addPeriod(settings.currentSalaryPeriod ?? todayIst().slice(0, 7), 1);
    const values = {
      ...payChangeStart(next, stored.payType, stored.salaryRevisions, null),
      amount: '18000',
      ownSplit: true,
      basicPercent: '40',
      hraPercent: '50',
      allowances: [{ name: 'Conveyance', amount: '1600' }],
    };
    expect(payChangeProblems(values)).toEqual({});
    const changed = await client.addSalaryRevision(personId, payChangeBody(values));
    expect(revisionsNewestFirst(changed.salaryRevisions)[0]).toEqual({
      effectiveFrom: next,
      payType: 'MONTHLY',
      amount: 18000,
      structure: expect.objectContaining({
        basicPercent: 40,
        hraPercent: 50,
        allowances: [{ name: 'Conveyance', amount: 1600 }],
      }),
    });
    const again = await client.addSalaryRevision(
      personId,
      payChangeBody({ ...values, amount: '650', payType: 'DAILY' }),
    );
    expect(again.salaryRevisions).toHaveLength(2);
    expect(revisionsNewestFirst(again.salaryRevisions)[0]).toMatchObject({
      payType: 'DAILY',
      amount: 650,
      structure: null,
    });
    const daily = await refusal(
      client.addSalaryRevision(personId, {
        ...payChangeBody(values),
        payType: 'DAILY',
      }),
    );
    expect(daily).toEqual({
      status: 400,
      message: 'A daily wage is paid as one amount, without a structure',
    });
    const tooMuch = await refusal(
      client.addSalaryRevision(
        personId,
        payChangeBody({
          ...values,
          amount: '2000',
          allowances: [{ name: 'Fuel', amount: '1900' }],
        }),
      ),
    );
    expect(tooMuch.message).toBe(
      "Basic, HRA and the allowances come to more than the month's salary",
    );
  });

  it('giving the shop hours (or a shift) from today removes own hours and adds to the history', async () => {
    await signIn();
    const settings = await client.peopleSettings();
    const shift = (settings.shifts ?? [])[0]?.id ?? '';
    const result = await client.changeShifts(shiftChangeBody([personId], shift, todayIst()));
    expect(result).toEqual({ changed: 1, skipped: 0, ownHoursCleared: 1 });
    const after = await client.employeeFull(personId);
    expect(after).toMatchObject({ workStart: null, workEnd: null, breakStart: null });
    expect(after.shiftChanges).toEqual([
      expect.objectContaining({ from: todayIst(), shiftId: shift || null }),
    ]);
    expect(after.hoursSource).toBe(shift ? 'SHIFT' : 'SHOP');
    // the same day again replaces the entry: a retry is safe
    await client.changeShifts(shiftChangeBody([personId], '', todayIst()));
    expect((await client.employeeFull(personId)).shiftChanges).toHaveLength(1);
    const gone = await refusal(
      client.changeShifts(shiftChangeBody([personId], 'no-such-shift', todayIst())),
    );
    expect(gone).toEqual({
      status: 400,
      message: 'This shift no longer exists. Reload and try again',
    });
  });

  it('logins: a free login links and unlinks through the full-record save', async () => {
    await signIn();
    const stored = await client.employeeFull(personId);
    const logins = await client.linkableLogins();
    expect(logins.length).toBeGreaterThan(0);
    expect(logins[0]).toEqual(
      expect.objectContaining({ userId: expect.any(String), role: expect.any(String) }),
    );
    const free = loginsFor(logins, personId, null, null, false).find((l) => l.role !== 'OWNER');
    if (!free) return;
    await client.updateEmployee(personId, employeePatchBody(stored, { userId: free.userId }, true));
    const linked = await client.employeeFull(personId);
    expect(linked.userId).toBe(free.userId);
    expect((await client.linkableLogins()).find((l) => l.userId === free.userId)).toMatchObject({
      linkedEmployeeId: personId,
    });
    await client.updateEmployee(personId, employeePatchBody(linked, { userId: null }, true));
    expect((await client.employeeFull(personId)).userId).toBeNull();
  });

  it('pairing: a code of 8 characters for 15 minutes; unpair is safe to repeat', async () => {
    await signIn();
    expect((await client.pairingState(personId)).state).toBe('NOT_PAIRED');
    const code = await client.createPairingCode(personId);
    expect(code.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(code.qrPayload).toBe(`https://stockkart.in/attendance/pair#${code.code}`);
    expect(groupedCode(code.code)).toHaveLength(9);
    const left = secondsLeft(code.expiresAt);
    expect(left).toBeGreaterThan(14 * 60);
    expect(left).toBeLessThanOrEqual(15 * 60);
    const state = await client.pairingState(personId);
    expect(state.state).toBe('NOT_PAIRED');
    // the answer of the create carries nanoseconds, the stored code milliseconds
    expect(
      Math.abs(Date.parse(state.pendingCode?.expiresAt ?? '') - Date.parse(code.expiresAt)),
    ).toBeLessThan(1000);
    expect((await client.unpairPhone(personId)).state).toBe('NOT_PAIRED');
    expect((await client.unpairPhone(personId)).state).toBe('NOT_PAIRED');
  });

  it('profile changes of every outcome, the person’s advances and the payslip months read', async () => {
    await signIn();
    for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const) {
      const list = await client.profileChangesOf(status);
      expect(Array.isArray(list)).toBe(true);
      expect(list.every((c) => c.status === status)).toBe(true);
    }
    expect(await client.employeeAdvances(personId)).toEqual([]);
    const someone = (await client.peopleList({ status: 'ACTIVE', size: 50 })).items.find(
      (e) => e.id !== personId,
    );
    if (someone) {
      const theirs = await client.employeeAdvances(someone.id);
      expect(theirs.every((a) => a.employeeId === someone.id)).toBe(true);
      const months = payslipMonths(await client.payrollRuns(), someone);
      for (const run of months.slice(0, 1)) {
        const full = await client.payrollRun(run.id);
        expect(Array.isArray(full.lines)).toBe(true);
      }
    }
  });

  it('marks the person as left; a phone can then no longer be paired', async () => {
    await signIn();
    const left = await client.exitEmployee(personId, todayIst());
    expect(left.status).toBe('EXITED');
    const refused = await refusal(client.createPairingCode(personId));
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).not.toBe(401);
    const skipped = await client.changeShifts(shiftChangeBody([personId], '', todayIst()));
    expect(skipped).toEqual({ changed: 0, skipped: 1, ownHoursCleared: 0 });
  });

  it('a manager login is refused with 403, never 401, on what the screens hide from it', async () => {
    const ownerToken = token;
    try {
      const login = await client.login({ email: STAFF_EMAIL, password: STAFF_PASSWORD });
      token = login.accessToken;
    } catch {
      // No such demo login on this stack: nothing to check.
      token = ownerToken;
      return;
    }
    try {
      const access = await client.shopAccess();
      const can = (p: string) => (access.hr?.permissions ?? []).some((x) => x === p);
      if (!can('ADD_EDIT_EMPLOYEES')) {
        for (const call of [
          () => client.linkableLogins(),
          () => client.pairingState(personId),
          () => client.createPairingCode(personId),
          () => client.profileChangesOf('APPROVED'),
          () => client.changeShifts(shiftChangeBody([personId], '', todayIst())),
        ]) {
          expect((await refusal(call())).status).toBe(403);
        }
      }
      if (!can('VIEW_SALARIES') && can('VIEW_EMPLOYEES')) {
        const hidden = await client.employeeFull(personId);
        expect(hidden.payHidden).toBe(true);
        expect(hidden.salaryRevisions).toBeNull();
        expect(hidden.statutory).toBeNull();
      }
      expect(ended).toBe(0);
    } finally {
      token = ownerToken;
    }
  });
});
