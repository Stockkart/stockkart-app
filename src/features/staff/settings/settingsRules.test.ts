import { describe, expect, it } from 'vitest';

import { settingsDoc } from '../../../../test-support/staff-settings-fakes';
import {
  awayBlocked,
  captureDraftOf,
  captureLine,
  capturePatch,
  captureProblems,
  daysText,
  decimalOf,
  hoursDraftOf,
  hoursLine,
  hoursPatch,
  hoursProblems,
  hoursText,
  nextMonth,
  payRulesDraftOf,
  payRulesLine,
  payRulesPatch,
  payRulesProblems,
  payslipLine,
  payslipOf,
  payslipPatch,
  payslipProblems,
  salaryMonthDraftOf,
  salaryMonthLine,
  salaryMonthPatch,
  salaryMonthProblems,
  splitDraftOf,
  splitLine,
  splitPatch,
  splitProblems,
  statutoryDraftOf,
  statutoryLine,
  statutoryPatch,
  statutoryProblems,
  toggleDay,
  wholeIn,
} from './settingsRules';

/** `expect`, with a text's no-break spaces made plain so a test reads like the screen. */
const see = (value: unknown) =>
  expect(typeof value === 'string' ? value.replace(/\u00a0/g, ' ') : value);

describe('numbers as typed', () => {
  it('reads whole numbers inside a range only', () => {
    see(wholeIn(' 15 ', 0, 240)).toBe(15);
    see(wholeIn('241', 0, 240)).toBeNull();
    see(wholeIn('1.5', 0, 240)).toBeNull();
    see(wholeIn('', 0, 240)).toBeNull();
    see(wholeIn('-1', 0, 240)).toBeNull();
  });

  it('reads decimals with up to two places', () => {
    see(decimalOf('1.5')).toBe(1.5);
    see(decimalOf('4')).toBe(4);
    see(decimalOf('1.555')).toBeNull();
    see(decimalOf('abc')).toBeNull();
  });
});

describe('days and hours', () => {
  const doc = settingsDoc();

  it('names days Monday first and hours in words', () => {
    see(daysText(['SUNDAY', 'SATURDAY'])).toBe('Saturday, Sunday');
    see(daysText([])).toBe('none');
    see(hoursText('09:30', '18:30')).toBe(`9:30 am to 6:30 pm`);
    see(hoursText('22:00', '06:00')).toBe(`10:00 pm to 6:00 am next day`);
    see(hoursLine(doc)).toBe(`9:00 am to 9:00 pm · Sunday off`);
    see(nextMonth('2026-12')).toBe('2027-01');
    see(toggleDay(['SUNDAY'], 'SATURDAY')).toEqual(['SATURDAY', 'SUNDAY']);
    see(toggleDay(['SATURDAY', 'SUNDAY'], 'SUNDAY')).toEqual(['SATURDAY']);
  });

  it('sends hours, grace and half day, and leaves weekly off and the break out when unchanged', () => {
    const draft = hoursDraftOf(doc, '2026-12');
    see(hoursProblems(draft)).toEqual({});
    see(hoursPatch(draft, doc)).toEqual({
      workStart: '09:00',
      workEnd: '21:00',
      graceMinutes: 15,
      halfDayBelowHours: 4,
    });
  });

  it('sends a changed weekly off with its month, and a new break as a whole', () => {
    const draft = {
      ...hoursDraftOf(doc, '2026-12'),
      weeklyOff: toggleDay(['SUNDAY'], 'SATURDAY'),
      weeklyOffFrom: '2027-01',
      hasBreak: true,
      breakStart: '1300',
      breakMinutes: '30',
      breakBuffer: '',
    };
    see(hoursProblems(draft)).toEqual({});
    see(hoursPatch(draft, doc)).toMatchObject({
      weeklyOff: { effectiveFrom: '2027-01', days: ['SATURDAY', 'SUNDAY'] },
      breakTime: { breakStart: '13:00', breakMinutes: 30, breakBufferMinutes: 0 },
    });
  });

  it('turns the break off with an empty object, and keeps an unchanged break out', () => {
    const withBreak = settingsDoc({ breakStart: '13:00', breakMinutes: 30, breakBufferMinutes: 0 });
    const same = hoursDraftOf(withBreak, '2026-12');
    see(hoursPatch(same, withBreak).breakTime).toBeUndefined();
    see(hoursPatch({ ...same, hasBreak: false }, withBreak).breakTime).toEqual({});
  });

  it('says what is wrong under each field', () => {
    const draft = {
      ...hoursDraftOf(doc, '2026-12'),
      weeklyOff: [],
      workStart: '21:00',
      workEnd: '09:00',
      grace: '300',
      halfDay: '24',
      hasBreak: true,
      breakStart: '23:30',
      breakMinutes: '45',
      breakBuffer: '61',
    };
    const problems = hoursProblems(draft);
    see(Object.keys(problems).sort()).toEqual([
      'breakBuffer',
      'grace',
      'halfDay',
      'weeklyOff',
      'workEnd',
    ]);
    see(hoursProblems({ ...draft, breakBuffer: '0' }).breakStart).toBe(
      'The break and its buffer must end before midnight',
    );
    see(hoursProblems({ ...draft, weeklyOff: toggleDay([], 'MONDAY') }).weeklyOff).toBeUndefined();
  });
});

describe('pay rules and the salary month', () => {
  it('sends overtime, the rate and the basis', () => {
    const doc = settingsDoc({
      overtimeEnabled: true,
      overtimeMultiplier: 2,
      perDayBasis: 'FIXED_26',
    });
    const draft = payRulesDraftOf(doc);
    see(payRulesProblems(draft)).toEqual({});
    see(payRulesPatch(draft)).toEqual({
      overtimeEnabled: true,
      overtimeMultiplier: 2,
      perDayBasis: 'FIXED_26',
    });
    see(payRulesLine(doc)).toBe(`Overtime at 2 times · Always 26 days`);
    see(payRulesProblems({ ...draft, multiplier: '6' }).multiplier).toBeTruthy();
    see(payRulesLine(settingsDoc())).toContain('No overtime pay');
  });

  it('checks and sends the salary month', () => {
    const draft = salaryMonthDraftOf(settingsDoc({ payCycleStartDay: 26 }));
    see(salaryMonthProblems(draft)).toEqual({});
    see(salaryMonthPatch(draft)).toEqual({
      payCycleStartDay: 26,
      lockReminderDays: 2,
      reviewDays: 3,
    });
    see(
      Object.keys(salaryMonthProblems({ startDay: '29', remindDays: '8', reviewDays: '0' })),
    ).toEqual(['startDay', 'remindDays', 'reviewDays']);
    see(salaryMonthLine(settingsDoc({ payCycleStartDay: 26 }))).toBe(
      'Starts on day 26 of the month',
    );
    see(salaryMonthLine(settingsDoc())).toBe('The calendar month');
  });
});

describe('the salary split', () => {
  it('starts from 50% Basic and is off for a shop that never set it', () => {
    see(splitDraftOf(settingsDoc())).toEqual({
      enabled: false,
      basic: '50',
      hra: '0',
      allowances: [],
    });
    see(splitLine(settingsDoc())).toBe('Off: pay is one amount');
  });

  it('applies the server rules and sends the structure whole', () => {
    const draft = {
      enabled: true,
      basic: '50',
      hra: '40',
      allowances: [{ name: ' Conveyance ', amount: '1600' }],
    };
    see(splitProblems(draft)).toEqual({});
    see(splitPatch(draft)).toEqual({
      salaryStructure: {
        enabled: true,
        basicPercent: 50,
        hraPercent: 40,
        allowances: [{ name: 'Conveyance', amount: 1600 }],
      },
    });
    see(splitProblems({ ...draft, basic: '80', hra: '30' }).hra).toBe(
      'Basic and HRA together cannot be more than the salary',
    );
    see(
      splitProblems({
        ...draft,
        allowances: [
          { name: 'Food', amount: '100' },
          { name: 'food', amount: '50' },
        ],
      }).allowances,
    ).toBe('Two allowances are called food');
    see(
      splitProblems({ ...draft, allowances: [{ name: 'Food', amount: '0' }] }).allowances,
    ).toContain('Food must be more than 0');
    see(splitProblems({ ...draft, allowances: [{ name: '', amount: '5' }] }).allowances).toBe(
      'Each allowance needs a name',
    );
    see(
      splitLine(
        settingsDoc({
          salaryStructure: {
            enabled: true,
            basicPercent: 50,
            hraPercent: 40,
            allowances: [{ name: 'Conveyance', amount: 1600 }],
          },
        }),
      ),
    ).toBe(`Basic 50% · HRA 40% of Basic · 1 allowance`);
  });
});

describe('PF, ESI and professional tax', () => {
  it('needs a state for professional tax and sends all four values', () => {
    const draft = { ...statutoryDraftOf(settingsDoc()), pt: true };
    see(statutoryProblems(draft).state).toBe('Choose the state for professional tax');
    see(statutoryPatch({ ...draft, pf: true, state: 'KARNATAKA' })).toEqual({
      statutory: { pfEnabled: true, esiEnabled: false, ptEnabled: true, ptState: 'KARNATAKA' },
    });
    see(statutoryLine(settingsDoc())).toBe('PF off · ESI off · PT off');
  });
});

describe('attendance capture', () => {
  const located = settingsDoc({
    attendanceCapture: {
      selfCheckIn: false,
      biometricApp: true,
      locationCheck: true,
      shopLat: 12.9,
      shopLng: 77.6,
      radiusMetres: 100,
      outsideAction: 'BLOCK',
      awayAlerts: {
        enabled: false,
        awayAfterMinutes: 10,
        notifyApprovers: true,
        notifyWorker: true,
        workHoursOnly: true,
      },
    },
    pairedEmployeeCount: 2,
  });

  it('never sends away alerts or coordinates when they were not changed', () => {
    const draft = { ...captureDraftOf(located), radius: '150', outside: 'FLAG' as const };
    see(captureProblems(draft, true)).toEqual({});
    see(capturePatch(draft, located)).toEqual({
      attendanceCapture: {
        biometricApp: true,
        locationCheck: true,
        radiusMetres: 150,
        outsideAction: 'FLAG',
      },
    });
  });

  it('sends away alerts whole when switched on, and says what they need first', () => {
    const draft = { ...captureDraftOf(located), away: true, awayMinutes: '20' };
    see(awayBlocked(draft, true)).toBeNull();
    see(capturePatch(draft, located).attendanceCapture?.awayAlerts).toEqual({
      enabled: true,
      awayAfterMinutes: 20,
      notifyApprovers: true,
      notifyWorker: true,
      workHoursOnly: true,
    });
    see(awayBlocked({ ...draft, app: false }, true)).toBe('Turn on app check-in first.');
    see(awayBlocked({ ...draft, locationCheck: false }, true)).toBe(
      'Turn on the location check first.',
    );
    see(awayBlocked(draft, false)).toBe("Set the shop's location first.");
    see(captureProblems({ ...draft, awayMinutes: '3' }, true).awayMinutes).toBeTruthy();
  });

  it('saves the location check as off when the app is off, and checks the radius only when on', () => {
    const off = { ...captureDraftOf(located), app: false, radius: '5' };
    see(captureProblems(off, true)).toEqual({});
    see(capturePatch(off, located).attendanceCapture).toEqual({
      biometricApp: false,
      locationCheck: false,
      outsideAction: 'BLOCK',
    });
    see(captureProblems({ ...captureDraftOf(located), radius: '5' }, true).radius).toBeTruthy();
  });

  it('describes the capture in one line', () => {
    see(captureLine(located)).toBe(`App check-in on · only inside the shop · 2 phones paired`);
    see(captureLine(settingsDoc())).toBe('App check-in off');
  });
});

describe('payslip options', () => {
  it('fills in the defaults, trims the texts and sends the template whole', () => {
    const doc = settingsDoc();
    const template = { ...payslipOf(doc), title: '  Salary slip ', footerNote: '  ' };
    see(payslipProblems(template)).toEqual({});
    const sent = payslipPatch(template).payslip;
    see(sent?.title).toBe('Salary slip');
    see(sent?.footerNote).toBeNull();
    see(sent?.sections.joinDate).toBe(false);
    see(payslipLine(doc)).toBe(`Standard · Grey · 8 of 10 parts shown`);
  });

  it('refuses a text over its limit', () => {
    const template = {
      ...payslipOf(settingsDoc()),
      title: 'x'.repeat(41),
      headerNote: 'y'.repeat(101),
    };
    see(Object.keys(payslipProblems(template))).toEqual(['title', 'headerNote']);
  });
});
