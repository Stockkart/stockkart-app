import { describe, expect, it } from 'vitest';

import { settingsDoc } from '../../../../test-support/staff-settings-fakes';
import type { ShiftRow } from '../../../api/staffSettingsCalls';
import {
  breakEndText,
  breakInside,
  draftLine,
  EMPTY_SHIFT,
  firstBadStep,
  shiftDraftOf,
  shiftLength,
  shiftLine,
  shiftOf,
  shiftStepProblems,
  shiftsWith,
  shiftsWithout,
  type ShiftDraft,
} from './shiftForm';

/** `expect`, with a text's no-break spaces made plain so a test reads like the screen. */
const see = (value: unknown) =>
  expect(typeof value === 'string' ? value.replace(/\u00a0/g, ' ') : value);
const shop = settingsDoc({ breakStart: '13:00', breakMinutes: 30, breakBufferMinutes: 5 });
const noBreakShop = settingsDoc();
const morning: ShiftRow = {
  id: 's1',
  name: 'Morning',
  workStart: '07:00',
  workEnd: '15:00',
  breakStart: '11:00',
  breakMinutes: 20,
  breakBufferMinutes: null,
  graceMinutes: 10,
  activeEmployees: 4,
};
const evening: ShiftRow = {
  id: 's2',
  name: 'Evening',
  workStart: '15:00',
  workEnd: '23:00',
  breakStart: null,
  breakMinutes: null,
  breakBufferMinutes: null,
  graceMinutes: null,
  activeEmployees: 1,
};
const draft = (extra: Partial<ShiftDraft>): ShiftDraft => ({ ...EMPTY_SHIFT, ...extra });

describe('a shift in one line', () => {
  it('shows its hours, its break (the shop filling the blanks) and the people on it', () => {
    see(shiftLine(morning, shop, 4)).toBe(
      `7:00 am to 3:00 pm · 20 min break from 11:00 am · 4 people`,
    );
    see(shiftLine(evening, shop, 1)).toBe(
      `3:00 pm to 11:00 pm · 30 min break from 1:00 pm · 1 person`,
    );
    see(shiftLine(evening, noBreakShop)).toBe(`3:00 pm to 11:00 pm · No break`);
  });

  it('shows what is known so far while the form is filled', () => {
    see(draftLine(draft({ name: 'Night' }), shop)).toBe('Hours not set yet');
    see(draftLine(draft({ workStart: '22:00', workEnd: '0600' }), noBreakShop)).toBe(
      `10:00 pm to 6:00 am next day · No break · Late after 15 minutes`,
    );
  });
});

describe('the steps of the form', () => {
  it('name: needed, at most 30 characters, not the name of another shift', () => {
    const others = [morning, evening];
    see(shiftStepProblems('name', draft({}), others, shop).name).toBe('Give the shift a name');
    see(shiftStepProblems('name', draft({ name: ' morning ' }), others, shop).name).toBe(
      'There is already a shift called morning',
    );
    see(shiftStepProblems('name', draft({ id: 's1', name: 'Morning' }), others, shop)).toEqual({});
    see(shiftStepProblems('name', draft({ name: 'x'.repeat(31) }), others, shop).name).toBeTruthy();
  });

  it('hours: two times that differ, at most 16 hours, a night shift allowed', () => {
    see(shiftLength('22:00', '06:00')).toBe(480);
    see(
      shiftStepProblems('hours', draft({ workStart: '2200', workEnd: '0600' }), [], shop),
    ).toEqual({});
    see(
      shiftStepProblems('hours', draft({ workStart: '09:00', workEnd: '09:00' }), [], shop).workEnd,
    ).toBe('A shift must end at another time than it starts');
    see(
      shiftStepProblems('hours', draft({ workStart: '06:00', workEnd: '23:00' }), [], shop).workEnd,
    ).toBe('A shift may be at most 16 hours long');
    see(Object.keys(shiftStepProblems('hours', draft({}), [], shop))).toEqual([
      'workStart',
      'workEnd',
    ]);
  });

  it("break: the shop's break needs nothing; an own break must fit inside the shift", () => {
    const hours = { workStart: '07:00', workEnd: '15:00' };
    see(shiftStepProblems('break', draft(hours), [], noBreakShop)).toEqual({});
    see(
      shiftStepProblems(
        'break',
        draft({ ...hours, ownBreak: true, breakMinutes: '20' }),
        [],
        noBreakShop,
      ).breakStart,
    ).toBe('Set when the break starts (the shop has no break)');
    see(
      shiftStepProblems(
        'break',
        draft({ ...hours, ownBreak: true, breakStart: '11:00' }),
        [],
        noBreakShop,
      ).breakMinutes,
    ).toBe('Set how long the break is (the shop has no break)');
    see(
      shiftStepProblems('break', draft({ ...hours, ownBreak: true, breakMinutes: '20' }), [], shop),
    ).toEqual({});
    see(
      shiftStepProblems(
        'break',
        draft({ ...hours, ownBreak: true, breakStart: '14:50', breakMinutes: '20' }),
        [],
        shop,
      ).breakStart,
    ).toBe('The break must be inside the shift');
    see(
      shiftStepProblems('break', draft({ ...hours, ownBreak: true, breakMinutes: '200' }), [], shop)
        .breakMinutes,
    ).toBeTruthy();
    see(breakInside('02:00', 30, '22:00', '06:00')).toBe(true);
    see(breakInside('07:00', 30, '22:00', '06:00')).toBe(false);
  });

  it('late rule: empty uses the shop, else 0 to 120', () => {
    see(shiftStepProblems('late', draft({}), [], shop)).toEqual({});
    see(shiftStepProblems('late', draft({ grace: '121' }), [], shop).grace).toBeTruthy();
  });

  it('finds the first step that still has a problem before saving', () => {
    see(firstBadStep(draft({ name: 'Night' }), [], shop)?.step).toBe('hours');
    see(
      firstBadStep(draft({ name: 'Night', workStart: '22:00', workEnd: '06:00' }), [], shop),
    ).toBeNull();
  });

  it('says when the break ends and when someone is late from it', () => {
    see(breakEndText(draft({}), shop)).toBe(
      `The break ends at 1:30 pm. Late from break after 1:35 pm.`,
    );
    see(
      breakEndText(
        draft({ ownBreak: true, breakStart: '11:00', breakMinutes: '20', breakBuffer: '10' }),
        shop,
      ),
    ).toBe(`The break ends at 11:20 am. Late from break after 11:30 am.`);
    see(breakEndText(draft({}), noBreakShop)).toBe('');
  });
});

describe('what is saved', () => {
  it('sends empty parts as null (the shop value) and drops an own break that was switched off', () => {
    see(shiftOf(draft({ name: ' Night ', workStart: '2200', workEnd: '600', grace: '' }))).toEqual({
      id: null,
      name: 'Night',
      workStart: '22:00',
      workEnd: '06:00',
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
      graceMinutes: null,
    });
    see(shiftOf({ ...shiftDraftOf(morning), ownBreak: false })).toMatchObject({
      id: 's1',
      breakStart: null,
      breakMinutes: null,
      graceMinutes: 10,
    });
  });

  it('keeps a partial own break as stored', () => {
    const partial = shiftDraftOf({ ...evening, breakMinutes: 45 });
    see(partial.ownBreak).toBe(true);
    see(shiftOf(partial)).toMatchObject({ breakStart: null, breakMinutes: 45 });
  });

  it('saves the whole list: the other shifts unchanged, without the people count', () => {
    const changed = shiftsWith([morning, evening], { ...shiftDraftOf(evening), name: 'Late' });
    see(changed).toHaveLength(2);
    see(changed[0]).toEqual({
      id: 's1',
      name: 'Morning',
      workStart: '07:00',
      workEnd: '15:00',
      breakStart: '11:00',
      breakMinutes: 20,
      breakBufferMinutes: null,
      graceMinutes: 10,
    });
    see(changed[1].name).toBe('Late');
    const added = shiftsWith(
      [morning],
      draft({ name: 'Night', workStart: '22:00', workEnd: '06:00' }),
    );
    see(added.map((s) => s.id)).toEqual(['s1', null]);
    see(shiftsWithout([morning, evening], 's1').map((s) => s.id)).toEqual(['s2']);
  });
});
