/**
 * Parity (staff, settings): every HR settings screen rendered through the harness, with its main
 * action and what it sends.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LeaveType, ShopAccess } from '../../../api/contracts';
import type { HrRoleGrid, HrSettingsDoc, ShiftRow } from '../../../api/staffSettingsCalls';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { OWNER_HR } from '../../../../test-support/staff';
import { DEFAULT_SETTINGS, settingsDoc } from '../../../../test-support/staff-settings-fakes';
import { StaffSettingsScreen } from '../StaffSettingsScreen';
import { StaffAppPrivacyScreen, StaffCaptureScreen } from './StaffCaptureScreens';
import { StaffHolidayPasteScreen, StaffHolidaysScreen } from './StaffHolidaysScreens';
import { StaffLeaveTypeScreen, StaffLeaveTypesScreen } from './StaffLeaveTypesScreens';
import {
  StaffPayRulesScreen,
  StaffSalaryMonthRulesScreen,
  StaffSalarySplitScreen,
  StaffStatutoryScreen,
} from './StaffPayRulesScreens';
import { StaffPayslipOptionsScreen } from './StaffPayslipOptionsScreen';
import { StaffRolePermissionsScreen, StaffRolesScreen } from './StaffRolesScreens';
import { StaffShiftFormScreen, StaffShiftsScreen } from './StaffShiftsScreens';
import { StaffShopHoursScreen } from './StaffShopHoursScreen';

type Overrides = Parameters<typeof fakeClient>[0];

const owner = (doc: HrSettingsDoc = settingsDoc(), overrides: Overrides = {}) =>
  fakeClient({
    shopAccess: async () => OWNER_HR,
    hrSettingsDoc: async () => doc,
    saveHrSettings: async () => ({ ...doc, revision: (doc.revision ?? 0) + 1 }),
    ...overrides,
  });

/** A manager who may look at HR but not change its settings. */
const VIEWER: ShopAccess = {
  ...OWNER_HR,
  role: 'MANAGER',
  owner: false,
  hr: { permissions: ['VIEW_ATTENDANCE', 'VIEW_EMPLOYEES'], employeeId: null },
};

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(`${testID}-input`), { target: { value } });

const MORNING: ShiftRow = {
  id: 's1',
  name: 'Morning',
  workStart: '07:00',
  workEnd: '15:00',
  breakStart: null,
  breakMinutes: null,
  breakBufferMinutes: null,
  graceMinutes: 10,
  activeEmployees: 4,
};
const EVENING: ShiftRow = { ...MORNING, id: 's2', name: 'Evening', activeEmployees: 0 };

const CASUAL: LeaveType = {
  id: 'lt1',
  name: 'Casual',
  paid: true,
  yearlyQuotaDays: 12,
  joinRule: 'QUARTERLY',
  maxConsecutiveDays: 3,
  active: true,
  systemDefault: 'CASUAL',
};

describe('HR settings hub', () => {
  it('shows each topic with its value, the owner-only access row, and opens a topic', async () => {
    const client = owner(settingsDoc({ shifts: [MORNING, EVENING], payCycleStartDay: 26 }), {
      holidays: async () => [{ id: 'h1', date: '2026-01-26', name: 'Republic Day', year: 2026 }],
      leaveTypes: async () => [CASUAL],
    });
    renderScreen(<StaffSettingsScreen />, { client });
    expect((await screen.findByTestId('hr-settings-hours')).textContent).toContain(
      'Sunday\u00a0off',
    );
    expect(screen.getByTestId('hr-settings-shifts').textContent).toContain('2 shifts');
    expect(screen.getByTestId('hr-settings-shifts').textContent).toContain('Morning, Evening');
    expect(screen.getByTestId('hr-settings-salary-month').textContent).toContain(
      'Starts on day 26 of the month',
    );
    expect(screen.getByTestId('hr-settings-statutory').textContent).toContain('PF off');
    await waitFor(() =>
      expect(screen.getByTestId('hr-settings-leave-types').textContent).toContain('1 type in use'),
    );
    expect(screen.getByTestId('hr-settings-roles')).toBeTruthy();
    expect(screen.queryByTestId('hr-settings-steps')).toBeNull();
    fireEvent.click(screen.getByTestId('hr-settings-shifts'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffShifts');
  });

  it('shows the get-started steps until HR is set up, and the first one opens days and hours', async () => {
    const client = owner(DEFAULT_SETTINGS, {
      hrSetupStatus: async () => ({
        settingsSaved: false,
        employeeCount: 2,
        attendanceMarked: false,
      }),
    });
    renderScreen(<StaffSettingsScreen />, { client });
    expect((await screen.findByTestId('hr-settings-step-rules')).textContent).toContain(
      'Set your working rules',
    );
    expect(screen.getByTestId('hr-settings-step-people').textContent).toContain('Done');
    expect(screen.getByTestId('hr-settings-starting')).toBeTruthy();
    fireEvent.click(screen.getByTestId('hr-settings-step-rules'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffShopHours');
  });

  it('is read only without MANAGE_SETTINGS and never offers the role grid to a non-owner', async () => {
    const client = owner(settingsDoc(), { shopAccess: async () => VIEWER });
    renderScreen(<StaffSettingsScreen />, { client });
    expect(await screen.findByTestId('hr-settings-hours')).toBeTruthy();
    expect(screen.getByTestId('hr-settings-read-only')).toBeTruthy();
    expect(screen.queryByTestId('hr-settings-roles')).toBeNull();
  });
});

describe('Shop days and hours', () => {
  it('saves its own fields with the revision and goes back', async () => {
    const client = owner();
    renderScreen(<StaffShopHoursScreen />, { client });
    await screen.findByTestId('shop-hours-grace');
    type('shop-hours-grace', '20');
    fireEvent.click(screen.getByTestId('shop-hours-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.saveHrSettings).toHaveBeenCalledWith({
      workStart: '09:00',
      workEnd: '21:00',
      graceMinutes: 20,
      halfDayBelowHours: 4,
      revision: 4,
    });
  });

  it('asks which month a changed weekly off starts in, and sends the break as a whole', async () => {
    const client = owner();
    renderScreen(<StaffShopHoursScreen />, { client });
    await screen.findByTestId('shop-hours-off-SATURDAY');
    expect(screen.queryByTestId('shop-hours-off-from')).toBeNull();
    fireEvent.click(screen.getByTestId('shop-hours-off-SATURDAY'));
    expect(screen.getByTestId('shop-hours-off-from')).toBeTruthy();
    fireEvent.click(screen.getByTestId('shop-hours-break'));
    type('shop-hours-break-start', '13:00');
    type('shop-hours-break-length', '30');
    fireEvent.click(screen.getByTestId('shop-hours-save'));
    await waitFor(() => expect(client.saveHrSettings).toHaveBeenCalledTimes(1));
    const body = (client.saveHrSettings as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0][0] as { weeklyOff: { days: string[] }; breakTime: unknown };
    expect(body.weeklyOff.days).toEqual(['SATURDAY', 'SUNDAY']);
    expect(body.breakTime).toEqual({
      breakStart: '13:00',
      breakMinutes: 30,
      breakBufferMinutes: 0,
    });
  });

  it('the Save button is never dead: it shows what is wrong under the field', async () => {
    const client = owner();
    renderScreen(<StaffShopHoursScreen />, { client });
    await screen.findByTestId('shop-hours-end');
    type('shop-hours-end', '08:00');
    fireEvent.click(screen.getByTestId('shop-hours-save'));
    expect((await screen.findByTestId('shop-hours-end-error')).textContent).toContain(
      'The shop must close after it opens',
    );
    expect(client.saveHrSettings).not.toHaveBeenCalled();
  });

  it('when someone else saved first it shows the refusal, reads again and says so', async () => {
    let reads = 0;
    const client = owner(settingsDoc(), {
      hrSettingsDoc: async () => settingsDoc({ revision: reads++ === 0 ? 4 : 5, graceMinutes: 30 }),
      saveHrSettings: async () => {
        throw new ServerRefusal(409, 'Someone else changed this record. Reload and try again');
      },
    });
    renderScreen(<StaffShopHoursScreen />, { client });
    await screen.findByTestId('shop-hours-save');
    fireEvent.click(screen.getByTestId('shop-hours-save'));
    expect((await screen.findByTestId('shop-hours-error')).textContent).toContain(
      'Someone else changed this record',
    );
    expect(await screen.findByTestId('shop-hours-stale')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('has no Save button for a login that may only look', async () => {
    const client = owner(settingsDoc(), { shopAccess: async () => VIEWER });
    renderScreen(<StaffShopHoursScreen />, { client });
    expect(await screen.findByTestId('shop-hours-read-only')).toBeTruthy();
    expect(screen.queryByTestId('shop-hours-save')).toBeNull();
  });
});

describe('Shifts', () => {
  it('lists each shift in one line; a shift people are on cannot be deleted', async () => {
    const client = owner(settingsDoc({ shifts: [MORNING, EVENING] }));
    renderScreen(<StaffShiftsScreen />, { client });
    expect((await screen.findByTestId('shift-s1')).textContent).toContain('4\u00a0people');
    fireEvent.click(screen.getByTestId('shift-s1'));
    expect((await screen.findByTestId('shift-sheet-in-use')).textContent).toContain(
      '4 people are on Morning. Move them first.',
    );
    expect(screen.queryByTestId('shift-sheet-delete')).toBeNull();
    fireEvent.click(screen.getByTestId('shift-sheet-change'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffShiftForm', { id: 's1' });
  });

  it('deletes a shift after asking, by saving the list without it', async () => {
    const client = owner(settingsDoc({ shifts: [MORNING, EVENING] }));
    renderScreen(<StaffShiftsScreen />, { client });
    fireEvent.click(await screen.findByTestId('shift-s2'));
    fireEvent.click(await screen.findByTestId('shift-sheet-delete'));
    fireEvent.click(await screen.findByTestId('shift-sheet-delete-sheet-confirm'));
    await waitFor(() => expect(client.saveHrSettings).toHaveBeenCalledTimes(1));
    expect(client.saveHrSettings).toHaveBeenCalledWith({
      shifts: [
        {
          id: 's1',
          name: 'Morning',
          workStart: '07:00',
          workEnd: '15:00',
          breakStart: null,
          breakMinutes: null,
          breakBufferMinutes: null,
          graceMinutes: 10,
        },
      ],
      revision: 4,
    });
    expect((await screen.findByTestId('shifts-done')).textContent).toContain('Evening deleted');
  });

  it('adds a shift through the guided form, one step at a time', async () => {
    route.params = undefined;
    const client = owner(settingsDoc({ shifts: [MORNING] }));
    renderScreen(<StaffShiftFormScreen />, { client });
    await screen.findByTestId('shift-form-name');
    fireEvent.click(screen.getByTestId('shift-form-save'));
    expect((await screen.findByTestId('shift-form-name-error')).textContent).toContain(
      'Give the shift a name',
    );
    type('shift-form-name', 'Night');
    fireEvent.click(screen.getByTestId('shift-form-save'));
    type('shift-form-start', '22:00');
    type('shift-form-end', '06:00');
    expect(screen.getByTestId('shift-form-night')).toBeTruthy();
    expect(screen.getByTestId('shift-form-summary').textContent).toContain('next day');
    fireEvent.click(screen.getByTestId('shift-form-save'));
    expect(await screen.findByTestId('shift-form-break')).toBeTruthy();
    fireEvent.click(screen.getByTestId('shift-form-save'));
    type('shift-form-grace', '5');
    fireEvent.click(screen.getByTestId('shift-form-save'));
    expect((await screen.findByTestId('shift-form-review-late')).textContent).toContain(
      'Late after 5 minutes',
    );
    fireEvent.click(screen.getByTestId('shift-form-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const body = (client.saveHrSettings as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0][0] as { shifts: unknown[]; revision: number };
    expect(body.revision).toBe(4);
    expect(body.shifts).toHaveLength(2);
    expect(body.shifts[1]).toEqual({
      id: null,
      name: 'Night',
      workStart: '22:00',
      workEnd: '06:00',
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
      graceMinutes: 5,
    });
  });

  it('opens a stored shift for a change, and the back arrow goes one step back', async () => {
    route.params = { id: 's1' };
    const client = owner(settingsDoc({ shifts: [MORNING] }));
    renderScreen(<StaffShiftFormScreen />, { client });
    expect(((await screen.findByTestId('shift-form-name-input')) as HTMLInputElement).value).toBe(
      'Morning',
    );
    fireEvent.click(screen.getByTestId('shift-form-save'));
    expect(await screen.findByTestId('shift-form-start')).toBeTruthy();
    fireEvent.click(screen.getByTestId('shift-form-back'));
    expect(await screen.findByTestId('shift-form-name')).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

describe('Pay', () => {
  it('pay rules: overtime and the basis are saved', async () => {
    const client = owner();
    renderScreen(<StaffPayRulesScreen />, { client });
    fireEvent.click(await screen.findByTestId('pay-rules-overtime'));
    type('pay-rules-multiplier', '2');
    fireEvent.click(screen.getByTestId('pay-rules-basis-FIXED_26'));
    fireEvent.click(screen.getByTestId('pay-rules-save'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        overtimeEnabled: true,
        overtimeMultiplier: 2,
        perDayBasis: 'FIXED_26',
        revision: 4,
      }),
    );
  });

  it('salary month: shows the dates the typed days give, and the refusal of a locked start day', async () => {
    const client = owner(settingsDoc(), {
      saveHrSettings: async () => {
        throw new ServerRefusal(
          409,
          'The salary month start can be changed only before any payroll is finalised.',
        );
      },
    });
    renderScreen(<StaffSalaryMonthRulesScreen />, { client });
    await screen.findByTestId('salary-month-start');
    type('salary-month-start', '26');
    expect(screen.getByTestId('salary-month-dates').textContent).toContain('Attendance closes');
    fireEvent.click(screen.getByTestId('salary-month-save'));
    expect((await screen.findByTestId('salary-month-error')).textContent).toContain(
      'only before any payroll is finalised',
    );
    expect(client.saveHrSettings).toHaveBeenCalledWith({
      payCycleStartDay: 26,
      lockReminderDays: 2,
      reviewDays: 3,
      revision: 4,
    });
    // The revision did not change, so this was not "someone else saved first".
    expect(screen.queryByTestId('salary-month-stale')).toBeNull();
    type('salary-month-start', '40');
    fireEvent.click(screen.getByTestId('salary-month-save'));
    expect((await screen.findByTestId('salary-month-start-error')).textContent).toContain(
      'Write a day from 1 to 28',
    );
  });

  it('salary split: switched on with an allowance', async () => {
    const client = owner();
    renderScreen(<StaffSalarySplitScreen />, { client });
    fireEvent.click(await screen.findByTestId('salary-split-on'));
    type('salary-split-hra', '40');
    fireEvent.click(screen.getByTestId('salary-split-add-allowance'));
    fireEvent.click(screen.getByTestId('salary-split-save'));
    expect((await screen.findByTestId('salary-split-allowances-error')).textContent).toContain(
      'Each allowance needs a name',
    );
    type('salary-split-allowance-0-name', 'Conveyance');
    type('salary-split-allowance-0-amount', '1600');
    fireEvent.click(screen.getByTestId('salary-split-save'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        salaryStructure: {
          enabled: true,
          basicPercent: 50,
          hraPercent: 40,
          allowances: [{ name: 'Conveyance', amount: 1600 }],
        },
        revision: 4,
      }),
    );
  });

  it('PF, ESI and professional tax: the tax needs a state', async () => {
    const client = owner();
    renderScreen(<StaffStatutoryScreen />, { client });
    fireEvent.click(await screen.findByTestId('statutory-pf'));
    fireEvent.click(screen.getByTestId('statutory-pt'));
    fireEvent.click(screen.getByTestId('statutory-save'));
    expect((await screen.findByTestId('statutory-state-error')).textContent).toContain(
      'Choose the state',
    );
    fireEvent.click(screen.getByTestId('statutory-state-KARNATAKA'));
    fireEvent.click(screen.getByTestId('statutory-save'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        statutory: { pfEnabled: true, esiEnabled: false, ptEnabled: true, ptState: 'KARNATAKA' },
        revision: 4,
      }),
    );
  });

  it('payslip options: a switch and the title are saved with the whole template', async () => {
    const client = owner();
    renderScreen(<StaffPayslipOptionsScreen />, { client });
    fireEvent.click(await screen.findByTestId('payslip-options-joinDate'));
    fireEvent.click(screen.getByTestId('payslip-options-layout-COMPACT'));
    type('payslip-options-title', 'Salary slip');
    fireEvent.click(screen.getByTestId('payslip-options-save'));
    await waitFor(() => expect(client.saveHrSettings).toHaveBeenCalledTimes(1));
    const body = (client.saveHrSettings as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0][0] as {
      payslip: {
        title: string;
        layout: string;
        sections: { joinDate: boolean; dayCounts: boolean };
      };
    };
    expect(body.payslip.title).toBe('Salary slip');
    expect(body.payslip.layout).toBe('COMPACT');
    expect(body.payslip.sections.joinDate).toBe(true);
    expect(body.payslip.sections.dayCounts).toBe(true);
    expect(screen.getByTestId('payslip-options-computer')).toBeTruthy();
  });
});

describe('Attendance app', () => {
  it('warns that check-in works from anywhere, and keeps the location check off until the shop is located', async () => {
    const client = owner();
    renderScreen(<StaffCaptureScreen />, { client });
    fireEvent.click(await screen.findByTestId('capture-app'));
    expect(screen.getByTestId('capture-anywhere')).toBeTruthy();
    expect(screen.getByTestId('capture-location').textContent).toContain(
      "The shop's location is not set yet",
    );
    fireEvent.click(screen.getByTestId('capture-location'));
    expect(screen.queryByTestId('capture-radius')).toBeNull();
    fireEvent.click(screen.getByTestId('capture-save'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        attendanceCapture: {
          biometricApp: true,
          locationCheck: false,
          radiusMetres: 100,
          outsideAction: 'BLOCK',
        },
        revision: 4,
      }),
    );
  });

  it('with the shop located: radius, what happens outside, and away alerts', async () => {
    const doc = settingsDoc({
      attendanceCapture: {
        ...(DEFAULT_SETTINGS.attendanceCapture as NonNullable<HrSettingsDoc['attendanceCapture']>),
        biometricApp: true,
        locationCheck: true,
        shopLat: 12.9,
        shopLng: 77.6,
      },
    });
    const client = owner(doc);
    renderScreen(<StaffCaptureScreen />, { client });
    await screen.findByTestId('capture-radius');
    type('capture-radius', '20');
    fireEvent.click(screen.getByTestId('capture-save'));
    expect((await screen.findByTestId('capture-radius-error')).textContent).toContain('30');
    type('capture-radius', '150');
    fireEvent.click(screen.getByTestId('capture-outside-FLAG'));
    fireEvent.click(screen.getByTestId('capture-away'));
    type('capture-away-minutes', '20');
    fireEvent.click(screen.getByTestId('capture-save'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        attendanceCapture: {
          biometricApp: true,
          locationCheck: true,
          radiusMetres: 150,
          outsideAction: 'FLAG',
          awayAlerts: {
            enabled: true,
            awayAfterMinutes: 20,
            notifyApprovers: true,
            notifyWorker: true,
            workHoursOnly: true,
          },
        },
        revision: 4,
      }),
    );
  });

  it('asks for the working rules first in a shop that never saved its settings', async () => {
    const client = owner(DEFAULT_SETTINGS);
    renderScreen(<StaffCaptureScreen />, { client });
    expect(await screen.findByTestId('capture-rules-first')).toBeTruthy();
    expect(screen.queryByTestId('capture-save')).toBeNull();
  });

  it("shows the server's consent text", async () => {
    const client = owner(settingsDoc(), {
      attendanceAppConsent: async () => ({
        version: 2,
        recorded: ['Your check-in and check-out time'],
        neverRecorded: ['Your fingerprint'],
        visibility: ["The shop's managers can see your attendance"],
      }),
    });
    renderScreen(<StaffAppPrivacyScreen />, { client });
    expect((await screen.findByTestId('app-privacy-recorded')).textContent).toContain(
      'Your check-in and check-out time',
    );
    expect(screen.getByTestId('app-privacy-never').textContent).toContain('Your fingerprint');
  });
});

describe('Holidays', () => {
  it('adds a holiday (the duplicate refusal shows word for word) and opens "Add a list"', async () => {
    const client = owner(settingsDoc(), {
      holidays: async () => [{ id: 'h1', date: '2026-01-26', name: 'Republic Day', year: 2026 }],
      addHoliday: async () => {
        throw new ServerRefusal(409, 'This date is already a holiday');
      },
    });
    renderScreen(<StaffHolidaysScreen />, { client });
    expect((await screen.findByTestId('holiday-h1')).textContent).toContain('Republic Day');
    fireEvent.click(screen.getByTestId('holidays-add'));
    fireEvent.click(await screen.findByTestId('holiday-sheet-save'));
    expect((await screen.findByTestId('holiday-sheet-name-error')).textContent).toContain(
      'Write the name of the holiday',
    );
    type('holiday-sheet-name', 'Pongal');
    fireEvent.click(screen.getByTestId('holiday-sheet-save'));
    expect((await screen.findByTestId('holiday-sheet-error')).textContent).toContain(
      'This date is already a holiday',
    );
    fireEvent.click(screen.getByTestId('holiday-sheet-close'));
    fireEvent.click(screen.getByTestId('holidays-add-list'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'StaffHolidayPaste',
      expect.objectContaining({ year: expect.any(Number) }),
    );
  });

  it('a pasted list is shown back line by line and only the new rows are added', async () => {
    route.params = { year: 2027 };
    const client = owner(settingsDoc(), {
      holidays: async (year: number) =>
        year === 2027 ? [{ id: 'h1', date: '2027-01-26', name: 'Republic Day', year: 2027 }] : [],
      addHolidays: async () => ({ added: 1, skipped: 0 }),
    });
    renderScreen(<StaffHolidayPasteScreen />, { client });
    fireEvent.click(await screen.findByTestId('holiday-paste-add'));
    expect((await screen.findByTestId('holiday-paste-list-error')).textContent).toContain(
      'Type or paste at least one holiday',
    );
    // The test input is one line, so the list uses the `;` separator a one-line paste may have.
    type('holiday-paste-list', '26 Jan Republic Day; 15 Aug Independence Day; Diwali');
    await waitFor(() =>
      expect(screen.getByTestId('holiday-paste-row-1').textContent).toContain('Already a holiday'),
    );
    expect(screen.getByTestId('holiday-paste-row-2').textContent).toContain('New');
    expect(screen.getByTestId('holiday-paste-row-3').textContent).toContain(
      'Start the line with a date',
    );
    expect(screen.getByTestId('holiday-paste-add').textContent).toContain('Add 1 holiday');
    fireEvent.click(screen.getByTestId('holiday-paste-add'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.addHolidays).toHaveBeenCalledWith([
      { date: '2027-08-15', name: 'Independence Day' },
    ]);
  });
});

describe('Leave types', () => {
  it('lists the types and changes the leave year after asking', async () => {
    const client = owner(settingsDoc(), { leaveTypes: async () => [CASUAL] });
    renderScreen(<StaffLeaveTypesScreen />, { client });
    expect((await screen.findByTestId('leave-type-lt1')).textContent).toContain(
      'up\u00a0to\u00a03\u00a0in\u00a0a\u00a0row',
    );
    fireEvent.click(await screen.findByTestId('leave-types-year'));
    fireEvent.click(await screen.findByTestId('leave-types-year-sheet-option-APRIL'));
    fireEvent.click(await screen.findByTestId('leave-types-year-confirm-confirm'));
    await waitFor(() =>
      expect(client.saveHrSettings).toHaveBeenCalledWith({
        leaveYearStartMonth: 'APRIL',
        revision: 4,
      }),
    );
    fireEvent.click(screen.getByTestId('leave-type-lt1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffLeaveType', { id: 'lt1' });
  });

  it('edits every field of a type and keeps its join rule', async () => {
    route.params = { id: 'lt1' };
    const client = owner(settingsDoc(), {
      leaveTypes: async () => [CASUAL],
      updateLeaveType: async () => CASUAL,
    });
    renderScreen(<StaffLeaveTypeScreen />, { client });
    await screen.findByTestId('leave-type-in-row');
    type('leave-type-in-row', '5');
    fireEvent.click(screen.getByTestId('leave-type-active'));
    fireEvent.click(screen.getByTestId('leave-type-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.updateLeaveType).toHaveBeenCalledWith('lt1', {
      name: 'Casual',
      paid: true,
      yearlyQuotaDays: 12,
      joinRule: 'QUARTERLY',
      maxConsecutiveDays: 5,
      active: false,
    });
  });

  it('adds a type; the join rule shows only with days a year', async () => {
    route.params = undefined;
    const client = owner(settingsDoc(), { addLeaveType: async () => CASUAL });
    renderScreen(<StaffLeaveTypeScreen />, { client });
    fireEvent.click(await screen.findByTestId('leave-type-save'));
    expect((await screen.findByTestId('leave-type-name-error')).textContent).toContain(
      'Write the name of the leave type',
    );
    expect(screen.queryByTestId('leave-type-rule')).toBeNull();
    type('leave-type-name', 'Festival');
    type('leave-type-quota', '2');
    fireEvent.click(screen.getByTestId('leave-type-rule-FULL'));
    fireEvent.click(screen.getByTestId('leave-type-save'));
    await waitFor(() =>
      expect(client.addLeaveType).toHaveBeenCalledWith({
        name: 'Festival',
        paid: true,
        yearlyQuotaDays: 2,
        joinRule: 'FULL',
        maxConsecutiveDays: null,
        active: true,
      }),
    );
  });
});

describe('Who can do what', () => {
  const grid: HrRoleGrid = {
    roles: {
      ADMIN: ['VIEW_ATTENDANCE', 'VIEW_EMPLOYEES', 'SEND_NOTICES'],
      MANAGER: ['VIEW_ATTENDANCE', 'SELF_CHECK_IN'],
      CASHIER: [],
    },
    requires: {
      MARK_ATTENDANCE: ['VIEW_ATTENDANCE'],
      RUN_PAYROLL: ['VIEW_EMPLOYEES', 'VIEW_SALARIES'],
    },
    updatedAt: null,
    members: [{ userId: 'u2', role: 'MANAGER', permissions: ['SEND_NOTICES'] }],
  };
  const members = [
    { userId: 'u1', name: 'Rakesh', email: 'r@x.in', role: 'OWNER', active: true },
    { userId: 'u2', name: 'Ravi Kumar', email: 'ravi@x.in', role: 'MANAGER', active: true },
    { userId: 'u3', name: 'Sita', email: 'sita@x.in', role: 'CASHIER', active: true },
  ];

  it('lists the fixed owner row, the roles and the people with their own access', async () => {
    const client = owner(settingsDoc(), {
      hrRoleGrid: async () => grid,
      shopMembers: async () => members,
    });
    renderScreen(<StaffRolesScreen />, { client });
    expect((await screen.findByTestId('roles-owner')).textContent).toContain(
      'Can always do everything',
    );
    expect(screen.getByTestId('roles-ADMIN').textContent).toContain('3 of 11 allowed');
    expect(screen.getByTestId('roles-CASHIER').textContent).toContain('Nothing allowed');
    expect(screen.getByTestId('roles-member-u2').textContent).toContain('Ravi Kumar');
    fireEvent.click(screen.getByTestId('roles-MANAGER'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRolePermissions', { role: 'MANAGER' });
    fireEvent.click(screen.getByTestId('roles-choose'));
    fireEvent.click(await screen.findByTestId('roles-choose-u3'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRolePermissions', {
      role: 'CASHIER',
      userId: 'u3',
      name: 'Sita',
    });
  });

  it('a login that is not the owner is told so and the grid is never asked for', async () => {
    const client = owner(settingsDoc(), { shopAccess: async () => VIEWER });
    renderScreen(<StaffRolesScreen />, { client });
    expect(await screen.findByTestId('roles-owner-only')).toBeTruthy();
    expect(client.hrRoleGrid).not.toHaveBeenCalled();
  });

  it("a role's switches: one that needs others brings them, and they lock", async () => {
    route.params = { role: 'MANAGER' };
    const client = owner(settingsDoc(), {
      hrRoleGrid: async () => grid,
      saveHrRoleGrid: async () => grid,
    });
    renderScreen(<StaffRolePermissionsScreen />, { client });
    fireEvent.click(await screen.findByTestId('role-permissions-RUN_PAYROLL'));
    expect(screen.getByTestId('role-permissions-VIEW_SALARIES').textContent).toContain(
      'Needed by: Run payroll',
    );
    fireEvent.click(screen.getByTestId('role-permissions-VIEW_SALARIES'));
    fireEvent.click(screen.getByTestId('role-permissions-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.saveHrRoleGrid).toHaveBeenCalledWith({
      roles: {
        MANAGER: [
          'VIEW_ATTENDANCE',
          'VIEW_EMPLOYEES',
          'VIEW_SALARIES',
          'RUN_PAYROLL',
          'SELF_CHECK_IN',
        ],
      },
      knownPermissions: expect.not.arrayContaining(['SELF_CHECK_IN']),
    });
  });

  it("one person's own access is saved for that person", async () => {
    route.params = { role: 'MANAGER', userId: 'u2', name: 'Ravi Kumar' };
    const client = owner(settingsDoc(), {
      hrRoleGrid: async () => grid,
      saveHrMemberPermissions: async () => grid,
    });
    renderScreen(<StaffRolePermissionsScreen />, { client });
    expect((await screen.findByTestId('role-permissions-who')).textContent).toContain('Ravi Kumar');
    expect(screen.getByTestId('role-permissions-who').textContent).toContain(
      'Has their own access',
    );
    fireEvent.click(screen.getByTestId('role-permissions-VIEW_ATTENDANCE'));
    fireEvent.click(screen.getByTestId('role-permissions-save'));
    await waitFor(() =>
      expect(client.saveHrMemberPermissions).toHaveBeenCalledWith('u2', {
        permissions: ['VIEW_ATTENDANCE', 'SEND_NOTICES'],
        knownPermissions: expect.arrayContaining(['MANAGE_SETTINGS']),
      }),
    );
  });

  it("one person's own access can be reset to the role's, after asking", async () => {
    route.params = { role: 'MANAGER', userId: 'u2', name: 'Ravi Kumar' };
    const client = owner(settingsDoc(), {
      hrRoleGrid: async () => grid,
      resetHrMemberPermissions: async () => grid,
    });
    renderScreen(<StaffRolePermissionsScreen />, { client });
    fireEvent.click(await screen.findByTestId('role-permissions-reset'));
    fireEvent.click(await screen.findByTestId('role-permissions-reset-sheet-confirm'));
    await waitFor(() => expect(client.resetHrMemberPermissions).toHaveBeenCalledWith('u2'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });
});
