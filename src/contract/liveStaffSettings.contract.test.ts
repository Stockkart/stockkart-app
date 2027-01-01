/**
 * Parity (staff, settings): live contract test for the HR settings screens. Every request is built
 * with the app's own code (`staffSettingsCalls`, `settingsRules`, `shiftForm`, `holidayPaste`,
 * `leaveTypeForm`, `hrPermissions`) and sent to a real inventory-api, so a field name, path or
 * rule the server does not take fails here rather than on a phone. Skipped unless
 * `SHOP_CONTRACT_URL` is set (same variables as `liveStaff`); run one contract file at a time.
 *
 * It writes to that shop and puts back what it changed: settings values, shifts, holidays, the
 * role grid. Three things cannot be undone through the API and stay: the settings document
 * exists afterwards (`saved: true`, with the same values), the salary split is stored switched
 * off (it was never set before), and one leave type "Contract leave" stays switched off (a leave
 * type cannot be deleted). Point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import type { HrPermission } from '../api/contracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import type { HrSettingsDoc } from '../api/staffSettingsCalls';
import { createTransport, isNotReachable, isServerRefusal } from '../api/transport';
import { holidaysToAdd, parseHolidays } from '../features/staff/settings/holidayPaste';
import {
  GRID_PERMISSIONS,
  isGridRole,
  togglePermission,
} from '../features/staff/settings/hrPermissions';
import {
  leaveTypeBody,
  leaveTypeDraftOf,
  NEW_LEAVE_TYPE,
} from '../features/staff/settings/leaveTypeForm';
import { cycleRange, salaryPeriodOf } from '../features/staff/settings/payCycle';
import {
  captureDraftOf,
  capturePatch,
  hoursDraftOf,
  hoursPatch,
  nextMonth,
  payRulesDraftOf,
  payRulesPatch,
  payslipOf,
  payslipPatch,
  salaryMonthDraftOf,
  salaryMonthPatch,
  splitDraftOf,
  splitPatch,
  statutoryDraftOf,
  statutoryPatch,
  toggleDay,
  type SettingsPatch,
} from '../features/staff/settings/settingsRules';
import {
  EMPTY_SHIFT,
  shiftDraftOf,
  shiftsWith,
  shiftsWithout,
} from '../features/staff/settings/shiftForm';
import { staffGate } from '../features/staff/staffAccess';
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

live('inventory-api takes the HR settings requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const make = (bearer: () => string | null): ShopClient =>
    createShopClient({
      transport: createTransport((input, init) => fetch(input, init)),
      baseUrl: URL_ ?? '',
      token: bearer,
      shopId: () => shopId,
      onSessionEnded: () => undefined,
    });
  const client = make(() => token);

  async function signIn(): Promise<void> {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  /** Saves `patch` on top of the document as it is now, the way a screen does. */
  async function save(patch: SettingsPatch): Promise<HrSettingsDoc> {
    const doc = await client.hrSettingsDoc();
    return client.saveHrSettings({ ...patch, revision: doc.revision });
  }

  it('reads the whole settings document and the set-up status', async () => {
    await signIn();
    const doc = await client.hrSettingsDoc();
    expect(typeof doc.saved).toBe('boolean');
    expect(doc.workStart).toMatch(/^\d{2}:\d{2}$/);
    expect(Array.isArray(doc.currentWeeklyOffDays)).toBe(true);
    expect(Array.isArray(doc.shifts)).toBe(true);
    expect(doc.statutory).toHaveProperty('ptState');
    expect(doc.attendanceCapture).toHaveProperty('awayAlerts');
    expect(doc.payslip?.sections).toHaveProperty('amountInWords');
    expect(doc.payslipPictures).toHaveProperty('logo');
    expect(typeof doc.pairedEmployeeCount).toBe('number');
    // The salary month the server says today is in is the one the phone works out.
    expect(doc.currentSalaryPeriod).toBe(salaryPeriodOf(doc.payCycleStartDay, todayIst()));
    const status = await client.hrSetupStatus();
    expect(status.settingsSaved).toBe(doc.saved);
    expect(typeof status.employeeCount).toBe('number');
    expect(typeof status.attendanceMarked).toBe('boolean');
  });

  it('shop days and hours: a partial save with the revision, a stale revision is a 409, the break and the weekly off', async () => {
    await signIn();
    const before = await client.hrSettingsDoc();
    const month = todayIst().slice(0, 7);
    const draft = hoursDraftOf(before, month);
    const saved = await client.saveHrSettings({
      ...hoursPatch({ ...draft, grace: '25' }, before),
      revision: before.revision,
    });
    expect(saved.saved).toBe(true);
    expect(saved.graceMinutes).toBe(25);
    expect(saved.revision).not.toBe(before.revision);
    // Fields the screen does not own were not touched.
    expect(saved.overtimeEnabled).toBe(before.overtimeEnabled);
    expect(saved.payslip).toEqual(before.payslip);

    const stale = await refusal(
      client.saveHrSettings({ graceMinutes: 30, revision: (saved.revision ?? 0) + 7 }),
    );
    expect(stale.status).toBe(409);

    const withBreak = await save(
      hoursPatch(
        { ...hoursDraftOf(saved, month), hasBreak: true, breakStart: '13:00', breakMinutes: '30' },
        saved,
      ),
    );
    expect([withBreak.breakStart, withBreak.breakMinutes, withBreak.breakBufferMinutes]).toEqual([
      '13:00',
      30,
      0,
    ]);
    const late = await refusal(save({ workStart: '22:00', workEnd: '09:00' }));
    expect(late.status).toBe(400);
    expect(late.message).toContain('Work start must be before work end');

    // Weekly off from next month, then the stored days again from the same month.
    const next = nextMonth(month);
    const stored = withBreak.currentWeeklyOffDays ?? ['SUNDAY'];
    const changed = stored.includes('SATURDAY')
      ? toggleDay(stored, 'MONDAY')
      : toggleDay(stored, 'SATURDAY');
    const off = await save(
      hoursPatch(
        { ...hoursDraftOf(withBreak, month), weeklyOff: changed, weeklyOffFrom: next },
        withBreak,
      ),
    );
    expect(off.weeklyOffSchedule?.some((e) => e.effectiveFrom === next)).toBe(true);
    expect(off.currentWeeklyOffDays).toEqual(stored);
    await save({ weeklyOff: { effectiveFrom: next, days: stored } });

    // Back to what was stored: the grace, and the break as it was.
    const restored = await save({
      graceMinutes: before.graceMinutes ?? 15,
      breakTime:
        before.breakStart != null
          ? {
              breakStart: before.breakStart,
              breakMinutes: before.breakMinutes,
              breakBufferMinutes: before.breakBufferMinutes,
            }
          : {},
    });
    expect(restored.graceMinutes).toBe(before.graceMinutes);
    expect(restored.breakStart).toBe(before.breakStart);
  });

  it('pay rules and the salary month', async () => {
    await signIn();
    const before = await client.hrSettingsDoc();
    const rules = await save(payRulesPatch({ overtime: true, multiplier: '2', basis: 'FIXED_26' }));
    expect([rules.overtimeEnabled, rules.overtimeMultiplier, rules.perDayBasis]).toEqual([
      true,
      2,
      'FIXED_26',
    ]);
    expect((await refusal(save({ overtimeMultiplier: 6 }))).message).toContain('between 1 and 5');
    await save(payRulesPatch(payRulesDraftOf(before)));

    const month = await save(
      salaryMonthPatch({ ...salaryMonthDraftOf(before), remindDays: '0', reviewDays: '5' }),
    );
    expect([month.lockReminderDays, month.reviewDays]).toEqual([0, 5]);
    // The server's range for the current salary month is the one the phone shows.
    expect(month.currentSalaryPeriod).toBeTruthy();
    expect(cycleRange(month.currentSalaryPeriod ?? '', month.payCycleStartDay).from).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    // A new start day is refused once any salary month is finalised (the seed finalised one).
    const otherDay = (before.payCycleStartDay ?? 1) === 26 ? 25 : 26;
    try {
      const moved = await save({ payCycleStartDay: otherDay });
      expect(moved.payCycleStartDay).toBe(otherDay);
    } catch (error) {
      if (!isServerRefusal(error)) throw error;
      expect(error.status).toBe(409);
      expect(error.message).toContain('only before any payroll is finalised');
    }
    const back = await save(salaryMonthPatch(salaryMonthDraftOf(before)));
    expect(back.payCycleStartDay).toBe(before.payCycleStartDay);
    expect(back.reviewDays).toBe(before.reviewDays);
  });

  it('salary split and PF / ESI / professional tax', async () => {
    await signIn();
    const before = await client.hrSettingsDoc();
    const on = await save(
      splitPatch({
        enabled: true,
        basic: '50',
        hra: '40',
        allowances: [{ name: 'Conveyance', amount: '1600' }],
      }),
    );
    expect(on.salaryStructure).toMatchObject({ enabled: true, basicPercent: 50, hraPercent: 40 });
    expect(on.salaryStructure?.allowances?.[0]).toMatchObject({ name: 'Conveyance', amount: 1600 });
    const tooMuch = await refusal(
      save(splitPatch({ enabled: true, basic: '80', hra: '30', allowances: [] })),
    );
    expect(tooMuch.message).toBe('Basic and HRA together cannot be more than the salary');
    // Back to what it was; a split that was never set is stored switched off.
    const splitBack = await save(splitPatch({ ...splitDraftOf(before), enabled: false }));
    expect(splitBack.salaryStructure?.enabled).toBe(false);
    if (before.salaryStructure?.enabled) await save(splitPatch(splitDraftOf(before)));

    const noState = await refusal(
      save(statutoryPatch({ pf: false, esi: false, pt: true, state: null })),
    );
    expect(noState.message).toBe('Choose the state for professional tax');
    const pf = await save(statutoryPatch({ pf: true, esi: true, pt: true, state: 'KARNATAKA' }));
    expect(pf.statutory).toEqual({
      pfEnabled: true,
      esiEnabled: true,
      ptEnabled: true,
      ptState: 'KARNATAKA',
    });
    const back = await save(statutoryPatch(statutoryDraftOf(before)));
    expect(back.statutory?.pfEnabled).toBe(Boolean(before.statutory?.pfEnabled));
  });

  it('attendance app: the switch, the radius, and what the location check and away alerts need', async () => {
    await signIn();
    const before = await client.hrSettingsDoc();
    const draft = captureDraftOf(before);
    const on = await save(
      capturePatch({ ...draft, app: true, radius: '150', outside: 'FLAG' }, before),
    );
    expect(on.attendanceCapture).toMatchObject({
      biometricApp: true,
      radiusMetres: 150,
      outsideAction: 'FLAG',
    });
    if (before.attendanceCapture?.shopLat == null) {
      // No shop location on this stack: the server refuses what the screen never offers.
      const noShop = await refusal(save({ attendanceCapture: { locationCheck: true } }));
      expect(noShop.status).toBe(400);
      expect(noShop.message).toContain('Set the shop location');
      const away = await refusal(
        save({
          attendanceCapture: {
            awayAlerts: {
              enabled: true,
              awayAfterMinutes: 10,
              notifyApprovers: true,
              notifyWorker: true,
              workHoursOnly: true,
            },
          },
        }),
      );
      expect(away.message).toContain('To turn on Away alerts, first');
    }
    expect((await refusal(save({ attendanceCapture: { radiusMetres: 20 } }))).status).toBe(400);
    const back = await save(capturePatch(draft, on));
    expect(back.attendanceCapture?.biometricApp).toBe(before.attendanceCapture?.biometricApp);
    expect(back.attendanceCapture?.radiusMetres).toBe(before.attendanceCapture?.radiusMetres);
    expect(back.attendanceCapture?.awayAlerts).toEqual(before.attendanceCapture?.awayAlerts);
  });

  it('payslip options: the template is sent whole and read back', async () => {
    await signIn();
    const before = await client.hrSettingsDoc();
    const template = payslipOf(before);
    const saved = await save(
      payslipPatch({
        ...template,
        layout: 'COMPACT',
        accent: 'NAVY',
        title: '  Salary slip ',
        footerNote: 'Ask the owner about pay',
        sections: { ...template.sections, joinDate: true, amountInWords: false },
      }),
    );
    expect(saved.payslip).toMatchObject({
      layout: 'COMPACT',
      accent: 'NAVY',
      title: 'Salary slip',
      headerNote: null,
      footerNote: 'Ask the owner about pay',
    });
    expect(saved.payslip?.sections.joinDate).toBe(true);
    expect(saved.payslip?.sections.amountInWords).toBe(false);
    const long = await refusal(save(payslipPatch({ ...template, title: 'x'.repeat(41) })));
    expect(long.message).toContain('at most 40 characters');
    const back = await save(payslipPatch(template));
    expect(back.payslip).toEqual(before.payslip);
  });

  it('shifts: add, change, the rules the form applies, and delete', async () => {
    await signIn();
    const name = `Contract ${Date.now().toString(36)}`.slice(0, 30);
    const start = await client.hrSettingsDoc();
    const added = await save({
      shifts: shiftsWith(start.shifts ?? [], {
        ...EMPTY_SHIFT,
        name,
        workStart: '22:00',
        workEnd: '06:00',
        grace: '5',
      }),
    });
    const mine = (added.shifts ?? []).find((s) => s.name === name);
    expect(mine).toMatchObject({
      workStart: '22:00',
      workEnd: '06:00',
      breakStart: null,
      graceMinutes: 5,
      activeEmployees: 0,
    });
    expect(mine?.id).toBeTruthy();
    try {
      const changed = await save({
        shifts: shiftsWith(added.shifts ?? [], {
          ...shiftDraftOf(mine as NonNullable<typeof mine>),
          ownBreak: true,
          breakStart: '02:00',
          breakMinutes: '30',
          grace: '',
        }),
      });
      const after = (changed.shifts ?? []).find((s) => s.id === mine?.id);
      expect(after).toMatchObject({ breakStart: '02:00', breakMinutes: 30, graceMinutes: null });
      // Every other shift came back as it was.
      expect((changed.shifts ?? []).length).toBe((added.shifts ?? []).length);

      const twice = await refusal(
        save({
          shifts: shiftsWith(changed.shifts ?? [], {
            ...EMPTY_SHIFT,
            name: name.toUpperCase(),
            workStart: '09:00',
            workEnd: '17:00',
          }),
        }),
      );
      expect(twice.message).toContain('There is already a shift called');
      const outside = await refusal(
        save({
          shifts: shiftsWith(changed.shifts ?? [], {
            ...shiftDraftOf(after as NonNullable<typeof after>),
            breakStart: '12:00',
          }),
        }),
      );
      expect(outside.message).toContain('the break must be inside the shift');
      const tooLong = await refusal(
        save({
          shifts: shiftsWith(changed.shifts ?? [], {
            ...shiftDraftOf(after as NonNullable<typeof after>),
            workEnd: '21:00',
            ownBreak: false,
          }),
        }),
      );
      expect(tooLong.message).toContain('at most 16 hours');
    } finally {
      const now = await client.hrSettingsDoc();
      const gone = await client.saveHrSettings({
        shifts: shiftsWithout(now.shifts ?? [], mine?.id ?? ''),
        revision: now.revision,
      });
      expect((gone.shifts ?? []).some((s) => s.id === mine?.id)).toBe(false);
      expect((gone.shifts ?? []).length).toBe((start.shifts ?? []).length);
    }
  });

  it('holidays: a typed list is added in one request, a second time skips, then they are removed', async () => {
    await signIn();
    const year = 2090;
    const existing = new Set((await client.holidays(year)).map((h) => h.date));
    const rows = parseHolidays(
      '3 Mar Contract day one\n2090-03-04, Contract day two',
      year,
      existing,
    );
    const list = holidaysToAdd(rows);
    try {
      if (list.length > 0) {
        const first = await client.addHolidays(list);
        expect(first).toEqual({ added: list.length, skipped: 0 });
      }
      const again = await client.addHolidays([
        { date: '2090-03-03', name: 'Contract day one' },
        { date: '2090-03-04', name: 'Contract day two' },
      ]);
      expect(again).toEqual({ added: 0, skipped: 2 });
      const twice = await refusal(
        client.addHolidays([
          { date: '2090-03-05', name: 'A' },
          { date: '2090-03-05', name: 'B' },
        ]),
      );
      expect(twice.status).toBe(400);
      expect(twice.message).toContain('is in the list more than once');
      expect((await refusal(client.addHolidays([]))).message).toBe('Send at least one holiday');
    } finally {
      for (const h of await client.holidays(year)) {
        if (h.name.startsWith('Contract day')) await client.deleteHoliday(h.id);
      }
    }
    expect((await client.holidays(year)).some((h) => h.name.startsWith('Contract day'))).toBe(
      false,
    );
  });

  it('leave types: every field is saved, and a null join rule keeps the stored one', async () => {
    await signIn();
    const NAME = 'Contract leave';
    const types = await client.leaveTypes();
    const mine =
      types.find((lt) => lt.name === NAME) ??
      (await client.addLeaveType(leaveTypeBody({ ...NEW_LEAVE_TYPE, name: NAME, quota: '2' })));
    const on = await client.updateLeaveType(
      mine.id,
      leaveTypeBody({
        ...leaveTypeDraftOf(mine),
        paid: false,
        quota: '4.5',
        joinRule: 'QUARTERLY',
        maxInRow: '2',
        active: true,
      }),
    );
    expect(on).toMatchObject({
      name: NAME,
      paid: false,
      yearlyQuotaDays: 4.5,
      joinRule: 'QUARTERLY',
      maxConsecutiveDays: 2,
      active: true,
    });
    // What the wave 5 sheet sent: a null rule and a null On / Off keep both.
    const kept = await client.updateLeaveType(mine.id, {
      name: NAME,
      paid: true,
      yearlyQuotaDays: null,
      joinRule: null,
      maxConsecutiveDays: null,
      active: null,
    });
    expect(kept).toMatchObject({ joinRule: 'QUARTERLY', active: true, yearlyQuotaDays: null });
    const taken = await refusal(
      client.addLeaveType(leaveTypeBody({ ...NEW_LEAVE_TYPE, name: NAME.toUpperCase() })),
    );
    expect(taken.message).toBe('A leave type with this name already exists');
    const off = await client.updateLeaveType(
      mine.id,
      leaveTypeBody({ ...leaveTypeDraftOf(kept), active: false }),
    );
    expect(off.active).toBe(false);
  });

  it('who can do what: a role row is closed under what it needs, and one person can have their own', async () => {
    await signIn();
    const before = await client.hrRoleGrid();
    expect(Object.keys(before.roles).sort()).toEqual(['ADMIN', 'CASHIER', 'MANAGER']);
    expect(before.requires.RUN_PAYROLL).toEqual(
      expect.arrayContaining(['VIEW_SALARIES', 'VIEW_EMPLOYEES']),
    );
    const cashier = before.roles.CASHIER ?? [];
    const knownPermissions: HrPermission[] = [...GRID_PERMISSIONS];
    try {
      const saved = await client.saveHrRoleGrid({
        roles: { CASHIER: togglePermission(cashier, 'MANAGE_ADVANCES', true, before.requires) },
        knownPermissions,
      });
      expect(saved.roles.CASHIER).toEqual(
        expect.arrayContaining(['MANAGE_ADVANCES', 'VIEW_SALARIES', 'VIEW_EMPLOYEES']),
      );
      // A role left out keeps its row.
      expect(saved.roles.ADMIN).toEqual(before.roles.ADMIN);
      // The server closes a row that leaves out what a permission needs.
      const closed = await client.saveHrRoleGrid({
        roles: { CASHIER: ['MARK_ATTENDANCE'] },
        knownPermissions,
      });
      expect(closed.roles.CASHIER).toEqual(
        expect.arrayContaining(['MARK_ATTENDANCE', 'VIEW_ATTENDANCE']),
      );
    } finally {
      const back = await client.saveHrRoleGrid({
        roles: {
          ADMIN: before.roles.ADMIN ?? [],
          MANAGER: before.roles.MANAGER ?? [],
          CASHIER: cashier,
        },
        knownPermissions,
      });
      expect(back.roles.CASHIER?.slice().sort()).toEqual(cashier.slice().sort());
    }

    const person = (await client.shopMembers()).find(
      (m) => m.active && isGridRole(m.role) && m.email !== STAFF_EMAIL,
    );
    if (!person || !isGridRole(person.role)) return;
    try {
      const own = await client.saveHrMemberPermissions(person.userId, {
        permissions: ['SEND_NOTICES'],
        knownPermissions,
      });
      expect(own.members?.find((m) => m.userId === person.userId)).toMatchObject({
        role: person.role,
        permissions: ['SEND_NOTICES'],
      });
      const reset = await client.resetHrMemberPermissions(person.userId);
      expect((reset.members ?? []).some((m) => m.userId === person.userId)).toBe(false);
    } catch (error) {
      // Not on this server: an image older than `origin/main` has no per-person permissions and
      // answers a bare 404 for the path. The role rows above are what it does have.
      if (!(isNotReachable(error) && error.status === 404)) throw error;
      expect(before.members).toBeUndefined();
    }
  });

  it('the consent text of the attendance app is public plain text', async () => {
    await signIn();
    const consent = await client.attendanceAppConsent();
    expect(consent.version).toBeGreaterThan(0);
    expect(consent.recorded.length).toBeGreaterThan(0);
    expect(consent.neverRecorded.length).toBeGreaterThan(0);
    expect(consent.visibility.length).toBeGreaterThan(0);
  });

  it('a manager reads the settings, and is refused (403, never signed out) what the phone hides', async () => {
    let staffToken: string | null = null;
    const staff = make(() => staffToken);
    staffToken = (await staff.login({ email: STAFF_EMAIL, password: STAFF_PASSWORD })).accessToken;
    const access = await staff.shopAccess();
    expect(access.owner).toBe(false);
    const gate = staffGate(access);
    if (!gate.sees('settings')) return;
    const doc = await staff.hrSettingsDoc();
    expect(typeof doc.saved).toBe('boolean');
    // Owner only: the phone shows "Who can do what" to the owner alone.
    const grid = await refusal(staff.hrRoleGrid());
    expect(grid.status).toBe(403);
    if (!gate.can('MANAGE_SETTINGS')) {
      const write = await refusal(
        staff.saveHrSettings({ graceMinutes: doc.graceMinutes ?? 15, revision: doc.revision }),
      );
      expect(write.status).toBe(403);
      expect((await refusal(staff.addHolidays([{ date: '2090-03-06', name: 'No' }]))).status).toBe(
        403,
      );
    }
  });
});
