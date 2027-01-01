/**
 * Parity (staff, people): every screen about one person rendered through the harness, with its
 * main action, plus what the People list, the person screen and the add form gained.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ShopAccess } from '../../../api/contracts';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { LINE, OWNER_HR, RUN, STORED } from '../../../../test-support/staff';
import { FULL, NOT_PAIRED, PEOPLE_SETTINGS } from '../../../../test-support/staff-people-fakes';
import { StaffPeopleScreen } from '../StaffPeopleScreen';
import { StaffPersonFormScreen } from '../StaffPersonFormScreen';
import { StaffPersonScreen } from '../StaffPersonScreen';
import { StaffPersonAdvancesScreen } from './StaffPersonAdvancesScreen';
import { StaffPersonBankScreen } from './StaffPersonBankScreen';
import { StaffPersonChangesScreen } from './StaffPersonChangesScreen';
import { StaffPersonLoginScreen } from './StaffPersonLoginScreen';
import { StaffPersonPayChangeScreen } from './StaffPersonPayChangeScreen';
import { StaffPersonPayScreen } from './StaffPersonPayScreen';
import { StaffPersonPayslipsScreen } from './StaffPersonPayslipsScreen';
import { StaffPersonPfScreen } from './StaffPersonPfScreen';
import { StaffPersonPhoneScreen } from './StaffPersonPhoneScreen';
import { StaffPersonShiftScreen } from './StaffPersonShiftScreen';
import { StaffShiftAssignScreen } from './StaffShiftAssignScreen';

const PAGE = { page: 0, size: 50, totalItems: 1, totalPages: 1 };

/** A manager as the server's defaults make one: people and attendance, no salaries, no edits. */
const MANAGER_HR: ShopAccess = {
  ...OWNER_HR,
  role: 'MANAGER',
  owner: false,
  hr: { permissions: ['VIEW_ATTENDANCE', 'MARK_ATTENDANCE', 'VIEW_EMPLOYEES'], employeeId: null },
};
/** Someone who may edit people but not see salaries. */
const EDITOR_HR: ShopAccess = {
  ...MANAGER_HR,
  hr: { permissions: ['VIEW_EMPLOYEES', 'ADD_EDIT_EMPLOYEES'], employeeId: null },
};

const owner = (overrides: Parameters<typeof fakeClient>[0] = {}) =>
  fakeClient({
    shopAccess: async () => OWNER_HR,
    employeeFull: async () => FULL,
    peopleSettings: async () => PEOPLE_SETTINGS,
    ...overrides,
  });

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(`${testID}-input`), { target: { value } });

describe('Person: the hub', () => {
  it('has a row per topic for the owner, each opening its screen', async () => {
    route.params = { id: 'e1' };
    renderScreen(<StaffPersonScreen />, { client: owner() });
    expect((await screen.findByTestId('person-shift')).textContent).toContain(
      'Own hours\u00a0· 7:00\u00a0am to 3:00\u00a0pm',
    );
    expect(screen.getByTestId('person-bank').textContent).toContain('Bank');
    expect(screen.getByTestId('person-pf').textContent).toContain('Not in PF');
    expect(screen.getByTestId('person-app').textContent).toContain('Uses the Attendance app');
    expect(screen.getByTestId('person-login').textContent).toContain('Linked to a login');
    const opens: Array<[string, string, object]> = [
      ['person-shift', 'StaffPersonShift', { id: 'e1' }],
      ['person-month', 'StaffPersonMonth', { employeeId: 'e1' }],
      ['person-pay', 'StaffPersonPay', { id: 'e1' }],
      ['person-bank', 'StaffPersonBank', { id: 'e1' }],
      ['person-pf', 'StaffPersonPf', { id: 'e1' }],
      ['person-payslips', 'StaffPersonPayslips', { id: 'e1' }],
      ['person-advances', 'StaffPersonAdvances', { id: 'e1' }],
      ['person-app', 'StaffPersonPhone', { id: 'e1' }],
      ['person-login', 'StaffPersonLogin', { id: 'e1' }],
      ['person-changes', 'StaffPersonChanges', { id: 'e1' }],
    ];
    for (const [testID, name, params] of opens) {
      fireEvent.click(screen.getByTestId(testID));
      expect(navigation.navigate).toHaveBeenLastCalledWith(name, params);
    }
  });

  it('a manager without salaries or edit rights sees no pay rows and cannot open app or login', async () => {
    route.params = { id: 'e1' };
    const masked = { ...FULL, payHidden: true, salaryRevisions: null, paymentMethod: null };
    renderScreen(<StaffPersonScreen />, {
      client: owner({ shopAccess: async () => MANAGER_HR, employeeFull: async () => masked }),
    });
    await screen.findByTestId('person-shift');
    for (const id of [
      'person-pay',
      'person-bank',
      'person-pf',
      'person-payslips',
      'person-changes',
    ])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByTestId('person-edit')).toBeNull();
    fireEvent.click(screen.getByTestId('person-app'));
    fireEvent.click(screen.getByTestId('person-login'));
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(screen.getByTestId('person-month')).toBeTruthy();
  });

  it('hides the salary rows when the plan leaves salaries out and the server enforces it', async () => {
    route.params = { id: 'e1' };
    renderScreen(<StaffPersonScreen />, {
      client: owner({
        planEntitlements: async () => ({
          planCode: 'BASIC',
          features: [],
          enforcement: 'ENFORCE',
          expiresAt: null,
        }),
      }),
    });
    await screen.findByTestId('person-pay');
    expect(screen.queryByTestId('person-payslips')).toBeNull();
    expect(screen.queryByTestId('person-advances')).toBeNull();
    expect(screen.queryByTestId('person-month')).toBeNull();
  });
});

describe('People: filter, count, more', () => {
  it('narrows by designation and app, says how many, and loads the next page', async () => {
    const client = owner({
      peopleList: async () => ({
        items: [STORED],
        page: { ...PAGE, totalItems: 120, totalPages: 3 },
      }),
      employeeDesignations: async () => ['Cashier', 'Helper'],
    });
    renderScreen(<StaffPeopleScreen />, { client });
    expect((await screen.findByTestId('people-count')).textContent).toBe('120 people');
    fireEvent.click(screen.getByTestId('people-narrow-button'));
    fireEvent.click(await screen.findByTestId('people-narrow-designation-Helper'));
    fireEvent.click(screen.getByTestId('people-narrow-paired-NOT_PAIRED'));
    fireEvent.click(screen.getByTestId('people-narrow-show'));
    await waitFor(() =>
      expect(client.peopleList).toHaveBeenLastCalledWith(
        expect.objectContaining({ designation: 'Helper', paired: false, page: 0 }),
      ),
    );
    expect(screen.getByTestId('people-narrow').textContent).toContain('Helper\u00a0· No app yet');
    fireEvent.click(screen.getByTestId('people-more'));
    await waitFor(() =>
      expect(client.peopleList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })),
    );
    fireEvent.click(screen.getByTestId('people-assign'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffShiftAssign');
  });
});

describe('Add person', () => {
  it('fills from a team login, sends the first pay and the link, then opens the person', async () => {
    const client = owner({
      linkableLogins: async () => [
        {
          userId: 'u5',
          name: 'Sita Devi',
          role: 'CASHIER',
          linkedEmployeeId: null,
          email: 'sita@shop.in',
          phone: '9811100002',
        },
      ],
      createEmployee: async () => ({ ...STORED, id: 'new1' }),
    });
    renderScreen(<StaffPersonFormScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-form-team-button'));
    fireEvent.click(await screen.findByTestId('person-form-team-u5'));
    expect((screen.getByTestId('person-form-name-input') as HTMLInputElement).value).toBe(
      'Sita Devi',
    );
    fireEvent.click(screen.getByTestId('person-form-pay-toggle'));
    type('person-form-pay-amount', '0');
    fireEvent.click(screen.getByTestId('person-form-save'));
    expect((await screen.findByTestId('person-form-pay-amount-error')).textContent).toContain(
      'More than 0',
    );
    expect(client.createEmployee).not.toHaveBeenCalled();
    type('person-form-pay-amount', '12000');
    fireEvent.click(screen.getByTestId('person-form-save'));
    await waitFor(() =>
      expect(client.createEmployee).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Sita Devi',
          designation: 'Cashier',
          email: 'sita@shop.in',
          userId: 'u5',
          payType: 'MONTHLY',
          salaryAmount: 12000,
        }),
      ),
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('StaffPerson', { id: 'new1' }),
    );
  });

  it('without view salaries there is no pay box and no team list; a full plan says so', async () => {
    const client = owner({
      shopAccess: async () => EDITOR_HR,
      createEmployee: async () => {
        throw new ServerRefusal(
          402,
          'Your plan covers 5 staff. Add extra staff to add more people.',
        );
      },
    });
    renderScreen(<StaffPersonFormScreen />, { client });
    await screen.findByTestId('person-form-name-input');
    type('person-form-name', 'Asha');
    expect(screen.queryByTestId('person-form-pay')).toBeNull();
    expect(screen.queryByTestId('person-form-team')).toBeNull();
    expect(client.linkableLogins).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('person-form-save'));
    expect((await screen.findByTestId('person-form-save-error')).textContent).toContain(
      'Your plan covers 5 staff',
    );
  });
});

describe('Shift and hours', () => {
  it('gives a shift from a day, warning that own hours go', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      changeShifts: async () => ({ changed: 1, skipped: 0, ownHoursCleared: 1 }),
    });
    renderScreen(<StaffPersonShiftScreen />, { client });
    expect((await screen.findByTestId('person-shift-today')).textContent).toContain('Own hours');
    // someone with own hours opens on Own hours; the shift side is one tap away
    expect(await screen.findByTestId('person-shift-start')).toBeTruthy();
    fireEvent.click(screen.getByTestId('person-shift-mode-SHIFT'));
    expect(screen.getByTestId('person-shift-removes-own').textContent).toContain(
      'Ravi Kumar has own hours',
    );
    fireEvent.click(screen.getByTestId('person-shift-pick-option-s2'));
    fireEvent.click(screen.getByTestId('person-shift-save'));
    fireEvent.click(screen.getByTestId('person-shift-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.changeShifts).toHaveBeenCalledTimes(1);
    expect(client.changeShifts).toHaveBeenCalledWith({
      employeeIds: ['e1'],
      shiftId: 's2',
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it('own hours: a wrong time shows under its box; a save changes only hours and break', async () => {
    route.params = { id: 'e1' };
    const client = owner({ updateEmployee: async () => STORED });
    renderScreen(<StaffPersonShiftScreen />, { client });
    await screen.findByTestId('person-shift-start');
    type('person-shift-end', '');
    fireEvent.click(screen.getByTestId('person-shift-save'));
    expect((await screen.findByTestId('person-shift-end-error')).textContent).toContain(
      'both a start and an end',
    );
    expect(client.updateEmployee).not.toHaveBeenCalled();
    type('person-shift-end', '16:30');
    type('person-shift-break-length', '45');
    fireEvent.click(screen.getByTestId('person-shift-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({
          workStart: '07:00',
          workEnd: '16:30',
          breakStart: '11:00',
          breakMinutes: 45,
          breakBufferMinutes: 5,
          paymentMethod: 'BANK',
          bankAccountNumber: '123456789012',
          userId: 'u9',
          payType: null,
          revision: 7,
        }),
      ),
    );
  });

  it('a stale record (409) is read again and the screen says so; the refusal stays word for word', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      updateEmployee: async () => {
        throw new ServerRefusal(409, 'Someone else changed this record. Reload and try again');
      },
    });
    renderScreen(<StaffPersonShiftScreen />, { client });
    await screen.findByTestId('person-shift-start');
    fireEvent.click(screen.getByTestId('person-shift-save'));
    expect((await screen.findByTestId('person-shift-save-error')).textContent).toContain(
      'Someone else changed this record',
    );
    expect(screen.getByTestId('person-shift-stale')).toBeTruthy();
    expect(client.employeeFull).toHaveBeenCalledTimes(2);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('someone who may not edit sees today and the history only', async () => {
    route.params = { id: 'e1' };
    renderScreen(<StaffPersonShiftScreen />, {
      client: owner({ shopAccess: async () => MANAGER_HR }),
    });
    await screen.findByTestId('person-shift-today');
    expect(screen.queryByTestId('person-shift-save')).toBeNull();
    expect(screen.queryByTestId('person-shift-mode')).toBeNull();
    fireEvent.click(screen.getByTestId('person-shift-history-toggle'));
    expect(screen.getByTestId('person-shift-scroll').textContent).toContain(
      'From 1\u00a0Apr\u00a02025: Morning',
    );
  });
});

describe('Give a shift to several people', () => {
  it('needs someone ticked, then sends the ticked people once and shows the server count', async () => {
    const other = {
      ...STORED,
      id: 'e2',
      name: 'Asha Devi',
      workStart: null,
      workEnd: null,
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
    };
    const client = owner({
      peopleList: async () => ({ items: [STORED, other], page: { ...PAGE, totalItems: 2 } }),
      changeShifts: async () => ({ changed: 2, skipped: 0, ownHoursCleared: 1 }),
    });
    renderScreen(<StaffShiftAssignScreen />, { client });
    fireEvent.click(await screen.findByTestId('shift-assign-save'));
    expect(document.body.textContent).toContain('Tick at least one person');
    expect(client.changeShifts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('shift-assign-all'));
    expect(screen.getByTestId('shift-assign-removes-own').textContent).toContain(
      '1 of the ticked has own hours',
    );
    fireEvent.click(screen.getByTestId('shift-assign-pick-option-s1'));
    fireEvent.click(screen.getByTestId('shift-assign-save'));
    fireEvent.click(screen.getByTestId('shift-assign-save'));
    expect((await screen.findByTestId('shift-assign-done')).textContent).toContain(
      '2 people now on Morning.',
    );
    expect(client.changeShifts).toHaveBeenCalledTimes(1);
    expect(client.changeShifts).toHaveBeenCalledWith(
      expect.objectContaining({ employeeIds: ['e1', 'e2'], shiftId: 's1' }),
    );
  });
});

describe('Pay', () => {
  it('lists the pay changes newest first and opens Change pay', async () => {
    route.params = { id: 'e1' };
    renderScreen(<StaffPersonPayScreen />, { client: owner() });
    expect((await screen.findByTestId('person-pay-now')).textContent).toContain(
      '₹\u00a015,000.00 a month',
    );
    const rows = screen.getByTestId('person-pay-list').textContent ?? '';
    expect(rows.indexOf('From Apr\u00a02026')).toBeLessThan(rows.indexOf('From Apr\u00a02025'));
    expect(rows).toContain('Own split: Basic 40%, HRA 50%, 1 allowance');
    expect(rows).toContain("Shop's split");
    fireEvent.click(screen.getByTestId('person-pay-change'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffPersonPayChange', { id: 'e1' });
  });

  it('is not shown to a login that may not see salaries', async () => {
    route.params = { id: 'e1' };
    const client = owner({ shopAccess: async () => EDITOR_HR });
    renderScreen(<StaffPersonPayScreen />, { client });
    expect(await screen.findByTestId('person-pay-not-allowed')).toBeTruthy();
    expect(screen.queryByTestId('person-pay-change')).toBeNull();
  });

  it('change pay: says what is missing, sends month, type, amount and the own split once', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      hrSettings: async () => ({ currentSalaryPeriod: '2026-12' } as never),
      addSalaryRevision: async () => FULL,
    });
    renderScreen(<StaffPersonPayChangeScreen />, { client });
    fireEvent.click(await screen.findByTestId('pay-change-save'));
    expect((await screen.findByTestId('pay-change-amount-error')).textContent).toContain(
      'More than 0',
    );
    expect(client.addSalaryRevision).not.toHaveBeenCalled();
    expect(screen.getByTestId('pay-change-month').textContent).toContain(
      'Months before Dec\u00a02026 keep the old pay.',
    );
    type('pay-change-amount', '18000');
    type('pay-change-allowance-0-amount', '2000');
    fireEvent.click(screen.getByTestId('pay-change-month-button'));
    fireEvent.click(await screen.findByTestId('pay-change-month-2027-01'));
    fireEvent.click(screen.getByTestId('pay-change-save'));
    fireEvent.click(screen.getByTestId('pay-change-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.addSalaryRevision).toHaveBeenCalledTimes(1);
    expect(client.addSalaryRevision).toHaveBeenCalledWith('e1', {
      effectiveFrom: '2027-01',
      payType: 'MONTHLY',
      amount: 18000,
      structure: {
        basicPercent: 40,
        hraPercent: 50,
        allowances: [{ name: 'Conveyance', amount: 2000 }],
      },
    });
  });

  it('change pay: a daily wage sends no split; a finalised month shows the refusal word for word', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      hrSettings: async () => ({ currentSalaryPeriod: '2026-12' } as never),
      addSalaryRevision: async () => {
        throw new ServerRefusal(409, 'Payroll for this month is finalised');
      },
    });
    renderScreen(<StaffPersonPayChangeScreen />, { client });
    fireEvent.click(await screen.findByTestId('pay-change-type-DAILY'));
    expect(screen.queryByTestId('pay-change-split')).toBeNull();
    type('pay-change-amount', '650');
    fireEvent.click(screen.getByTestId('pay-change-save'));
    expect((await screen.findByTestId('pay-change-error')).textContent).toContain(
      'Payroll for this month is finalised',
    );
    expect(client.addSalaryRevision).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ payType: 'DAILY', amount: 650, structure: null }),
    );
  });
});

describe('Paid by', () => {
  it('asks for the UPI ID, then saves UPI and clears the bank details only', async () => {
    route.params = { id: 'e1' };
    const client = owner({ updateEmployee: async () => STORED });
    renderScreen(<StaffPersonBankScreen />, { client });
    expect(
      ((await screen.findByTestId('person-bank-account-input')) as HTMLInputElement).value,
    ).toBe('123456789012');
    fireEvent.click(screen.getByTestId('person-bank-method-UPI'));
    fireEvent.click(screen.getByTestId('person-bank-save'));
    expect((await screen.findByTestId('person-bank-upi-error')).textContent).toContain(
      'Write the UPI ID',
    );
    type('person-bank-upi', 'ravi@okaxis');
    fireEvent.click(screen.getByTestId('person-bank-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({
          paymentMethod: 'UPI',
          upiId: 'ravi@okaxis',
          bankAccountNumber: null,
          ifsc: null,
          workStart: '07:00',
          statutory: STORED.statutory,
          revision: 7,
        }),
      ),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });
});

describe('PF, ESI and tax', () => {
  it('checks the UAN, then saves the numbers and choices as one block', async () => {
    route.params = { id: 'e1' };
    const client = owner({ updateEmployee: async () => STORED });
    renderScreen(<StaffPersonPfScreen />, { client });
    await screen.findByTestId('person-pf-uan-input');
    fireEvent.click(screen.getByTestId('person-pf-save'));
    expect((await screen.findByTestId('person-pf-uan-error')).textContent).toContain('12 digits');
    type('person-pf-uan', '100200300400');
    fireEvent.click(screen.getByTestId('person-pf-pf-YES'));
    fireEvent.click(screen.getByTestId('person-pf-esi-NO'));
    fireEvent.click(screen.getByTestId('person-pf-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({
          statutory: {
            pfOptOut: false,
            esiOptOut: true,
            ptExempt: false,
            uan: '100200300400',
            esiNumber: null,
          },
          paymentMethod: 'BANK',
        }),
      ),
    );
  });
});

describe('Attendance app', () => {
  it('pairs a phone: shows the QR, the code in two groups and the time left', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      createPairingCode: async () => ({
        code: 'ABCDEFGH',
        qrPayload: 'https://stockkart.in/attendance/pair#ABCDEFGH',
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      }),
    });
    renderScreen(<StaffPersonPhoneScreen />, { client });
    expect((await screen.findByTestId('person-phone-state')).textContent).toContain('Not paired');
    fireEvent.click(screen.getByTestId('person-phone-pair'));
    expect((await screen.findByTestId('person-phone-code')).textContent).toBe('ABCD-EFGH');
    expect(screen.getByTestId('person-phone-qr')).toBeTruthy();
    expect(screen.getByTestId('person-phone-left-time').textContent).toMatch(
      /Expires in 1[45]:\d\d/,
    );
    expect(client.createPairingCode).toHaveBeenCalledWith('e1');
  });

  it('a paired phone: replacing asks first; unpairing asks first and then unpairs', async () => {
    route.params = { id: 'e1' };
    const paired = {
      ...NOT_PAIRED,
      state: 'PAIRED' as const,
      phoneModel: 'Redmi Note 11',
      pairedAt: '2025-04-03T05:00:00Z',
    };
    const client = owner({
      pairingState: vi.fn().mockResolvedValueOnce(paired).mockResolvedValue(NOT_PAIRED),
      unpairPhone: async () => NOT_PAIRED,
    });
    renderScreen(<StaffPersonPhoneScreen />, { client });
    expect((await screen.findByTestId('person-phone-state')).textContent).toContain(
      'Redmi Note 11\u00a0· since 3\u00a0Apr\u00a02025\u00a0· no punches yet',
    );
    fireEvent.click(screen.getByTestId('person-phone-pair'));
    expect((await screen.findByTestId('person-phone-replace')).textContent).toContain(
      'Redmi Note 11 is already paired',
    );
    expect(client.createPairingCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('person-phone-replace-cancel'));
    fireEvent.click(screen.getByTestId('person-phone-unpair'));
    expect(client.unpairPhone).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('person-phone-unpair-sheet-confirm'));
    expect((await screen.findByTestId('person-phone-done')).textContent).toContain(
      'Phone unpaired',
    );
    expect(client.unpairPhone).toHaveBeenCalledWith('e1');
    await waitFor(() =>
      expect(screen.getByTestId('person-phone-state').textContent).toContain('Not paired'),
    );
  });

  it('"Don\'t watch location" is saved at once, changing nothing else', async () => {
    route.params = { id: 'e1' };
    const client = owner({ updateEmployee: async () => STORED });
    renderScreen(<StaffPersonPhoneScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-phone-watch-WATCH'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({ awayAlertsExempt: false, workStart: '07:00', revision: 7 }),
      ),
    );
  });

  it('someone who has left cannot be paired; a login without edit rights is told so', async () => {
    route.params = { id: 'e1' };
    const left = { ...FULL, status: 'EXITED' as const, exitDate: '2026-12-01' };
    const { unmount } = renderScreen(<StaffPersonPhoneScreen />, {
      client: owner({ employeeFull: async () => left }),
    });
    expect(await screen.findByTestId('person-phone-left')).toBeTruthy();
    expect(screen.queryByTestId('person-phone-pair')).toBeNull();
    unmount();
    renderScreen(<StaffPersonPhoneScreen />, {
      client: owner({ shopAccess: async () => MANAGER_HR }),
    });
    expect(await screen.findByTestId('person-phone-not-allowed')).toBeTruthy();
  });
});

describe('Login', () => {
  const LOGINS = [
    {
      userId: 'u9',
      name: 'Ravi Kumar',
      role: 'MANAGER',
      linkedEmployeeId: 'e1',
      email: null,
      phone: null,
    },
    {
      userId: 'u5',
      name: 'Sita Devi',
      role: 'CASHIER',
      linkedEmployeeId: null,
      email: null,
      phone: null,
    },
    {
      userId: 'u7',
      name: 'Someone',
      role: 'CASHIER',
      linkedEmployeeId: 'e2',
      email: null,
      phone: null,
    },
  ];

  it('offers free logins, and Save links the picked one (or unlinks)', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      linkableLogins: async () => LOGINS,
      updateEmployee: async () => STORED,
    });
    renderScreen(<StaffPersonLoginScreen />, { client });
    await screen.findByTestId('person-login-row-u9');
    expect(screen.queryByTestId('person-login-row-u7')).toBeNull();
    fireEvent.click(screen.getByTestId('person-login-row-none'));
    fireEvent.click(screen.getByTestId('person-login-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({ userId: null, designation: 'Cashier', revision: 7 }),
      ),
    );
  });

  it('linking a person with no designation takes it from the login’s role', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      employeeFull: async () => ({ ...FULL, userId: null, designation: null }),
      linkableLogins: async () => LOGINS,
      updateEmployee: async () => STORED,
    });
    renderScreen(<StaffPersonLoginScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-login-row-u5'));
    fireEvent.click(screen.getByTestId('person-login-save'));
    await waitFor(() =>
      expect(client.updateEmployee).toHaveBeenCalledWith(
        'e1',
        expect.objectContaining({ userId: 'u5', designation: 'Cashier' }),
      ),
    );
  });

  it('without view salaries: says who is linked and why it cannot be changed', async () => {
    route.params = { id: 'e1' };
    const client = owner({ shopAccess: async () => EDITOR_HR, linkableLogins: async () => LOGINS });
    renderScreen(<StaffPersonLoginScreen />, { client });
    expect((await screen.findByTestId('person-login-now')).textContent).toContain(
      'Linked to Ravi Kumar',
    );
    expect(screen.getByTestId('person-login-no-link')).toBeTruthy();
    expect(screen.queryByTestId('person-login-save')).toBeNull();
  });
});

describe('Profile changes, payslips, advances', () => {
  it('lists this person’s changes with how each ended; a waiting one leads to Requests', async () => {
    route.params = { id: 'e1' };
    const base = {
      employeeId: 'e1',
      employeeCode: 'EMP-004',
      employeeName: 'Ravi Kumar',
      before: { name: 'Ravi', phone: '9811100001' },
      requested: { name: 'Ravi Kumar', phone: '9811100001' },
      note: null,
    };
    const client = owner({
      profileChangesOf: async (status: string) =>
        status === 'PENDING'
          ? [{ ...base, id: 'c1', status, createdAt: '2026-12-20T10:00:00Z' }]
          : status === 'REJECTED'
          ? [
              {
                ...base,
                id: 'c2',
                status,
                createdAt: '2026-11-02T10:00:00Z',
                note: 'Use your ID name',
              },
              { ...base, id: 'c3', employeeId: 'e2', status, createdAt: '2026-11-03T10:00:00Z' },
            ]
          : [],
    });
    renderScreen(<StaffPersonChangesScreen />, { client });
    expect((await screen.findByTestId('person-changes-row-c1')).textContent).toContain('Waiting');
    expect(screen.getByTestId('person-changes-row-c2').textContent).toContain(
      'Name: Ravi → Ravi Kumar',
    );
    expect(screen.getByTestId('person-changes-row-c2').textContent).toContain('Use your ID name');
    expect(screen.queryByTestId('person-changes-row-c3')).toBeNull();
    expect(client.profileChangesOf).toHaveBeenCalledTimes(4);
    fireEvent.click(screen.getByTestId('person-changes-row-c1'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffRequests');
  });

  it('a payslip month opens that person’s line of the month’s run', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      payrollRuns: async () => [{ ...RUN, lines: [] }],
      payrollRun: async () => RUN,
    });
    renderScreen(<StaffPersonPayslipsScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-payslips-row-2026-11'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaryLine', {
        runId: 'r1',
        lineId: LINE.id,
      }),
    );
  });

  it('a month without this person’s line says so', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      payrollRuns: async () => [RUN],
      payrollRun: async () => ({ ...RUN, lines: [{ ...LINE, employeeId: 'e2' }] }),
    });
    renderScreen(<StaffPersonPayslipsScreen />, { client });
    fireEvent.click(await screen.findByTestId('person-payslips-row-2026-11'));
    expect((await screen.findByTestId('person-payslips-missing')).textContent).toContain(
      'There is no payslip for Nov\u00a02026.',
    );
  });

  it('advances show what the server says is still to recover', async () => {
    route.params = { id: 'e1' };
    const client = owner({
      employeeAdvances: async () => [
        {
          id: 'a1',
          employeeId: 'e1',
          employeeCode: 'EMP-004',
          employeeName: 'Ravi Kumar',
          date: '2026-12-05',
          amount: 5000,
          monthlyDeduction: 1000,
          paidBy: 'CASH' as const,
          note: null,
          status: 'ACTIVE' as const,
          recovered: 1000,
          outstanding: 4000,
          journalPosted: true,
          createdAt: null,
        },
      ],
    });
    renderScreen(<StaffPersonAdvancesScreen />, { client });
    const row = await screen.findByTestId('person-advances-row-a1');
    expect(row.textContent).toContain('₹\u00a04,000.00 to recover');
    expect(row.textContent).toContain('₹\u00a05,000.00');
    expect(client.employeeAdvances).toHaveBeenCalledWith('e1');
    fireEvent.click(screen.getByTestId('person-advances-give'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffGiveAdvance', { employeeId: 'e1' });
    await act(async () => undefined);
  });
});
