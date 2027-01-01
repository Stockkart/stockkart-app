import { describe, expect, it } from 'vitest';

import { groupsOf, testMenu } from './menuFixtures';
import {
  groupDraftOf,
  groupOf,
  groupOptionsText,
  groupProblems,
  groupRuleText,
  optionPrice,
  withMax,
  withMin,
  withOption,
  withRequired,
} from './groupForm';

const milk = () => groupsOf(testMenu())[0];
const addons = () => groupsOf(testMenu())[1];

describe('an extras group’s form', () => {
  it('a new group is optional, up to one, with two rows to type in', () => {
    expect(groupDraftOf(null)).toMatchObject({ required: false, min: 0, max: 1 });
    expect(groupDraftOf(null).options).toHaveLength(2);
  });

  it('a saved group opens with its options; a free option shows no price', () => {
    expect(groupDraftOf(milk()).options).toEqual([
      { id: 'dairy', name: 'Dairy milk', price: '', foodType: 'VEG', available: true },
      { id: 'oat', name: 'Oat milk', price: '40', foodType: 'VEG', available: true },
    ]);
    expect(groupDraftOf(addons()).options[2]).toMatchObject({ available: false, foodType: 'NONE' });
  });

  it('must choose = at least one; optional = none needed', () => {
    const on = withRequired(groupDraftOf(addons()), true);
    expect(on).toMatchObject({ required: true, min: 1, max: 2 });
    expect(withRequired(on, false)).toMatchObject({ required: false, min: 0, max: 2 });
  });

  it('the most stays between the least and the number of options', () => {
    const draft = groupDraftOf(addons());
    expect(withMax(draft, 9).max).toBe(3);
    expect(withMax(draft, 0).max).toBe(1);
    const required = { ...withRequired(draft, true), min: 2 };
    expect(withMax(required, 1).max).toBe(2);
    expect(withMin(required, 9).min).toBe(2);
    expect(withMin(required, 0).min).toBe(1);
    expect(withMin(draft, 2).min).toBe(0);
  });

  it('an option’s price: blank is free, never below 0', () => {
    expect(optionPrice('')).toBe(0);
    expect(optionPrice('40')).toBe(40);
    expect(optionPrice('12.50')).toBe(12.5);
    expect(optionPrice('-5')).toBeNull();
    expect(optionPrice('abc')).toBeNull();
  });
});

describe('what must be fixed before a save (the server’s rules)', () => {
  it('a name and at least one option', () => {
    expect(groupProblems(groupDraftOf(null))).toEqual({
      name: 'Type the group’s name.',
      options: 'Add at least one option.',
    });
  });

  it('options: named, once each, a price of 0 or more', () => {
    const draft = {
      ...groupDraftOf(null),
      name: 'Sauce',
      options: [
        { name: 'Mint', price: '', foodType: 'NONE' as const, available: true },
        { name: 'mint', price: '', foodType: 'NONE' as const, available: true },
        { name: 'Chilli', price: 'x', foodType: 'NONE' as const, available: true },
        { name: '', price: '10', foodType: 'NONE' as const, available: true },
      ],
    };
    expect(groupProblems(draft)).toEqual({
      'option-1': 'Two options have this name.',
      'option-2': 'Type the extra price, or leave it empty when it is free.',
      'option-3': 'Name this option.',
    });
  });

  it('nobody can pick more than there is', () => {
    const draft = { ...groupDraftOf(milk()), max: 3 };
    expect(groupProblems(draft)).toEqual({
      pick: 'A guest cannot pick more than the 2 options there are.',
    });
    expect(groupProblems(groupDraftOf(milk()))).toEqual({});
  });
});

describe('the group a save sends', () => {
  it('saved ids are kept, new options have none, unnamed rows are dropped', () => {
    const draft = withOption(groupDraftOf(milk()));
    draft.options[0].name = 'Cow milk';
    draft.options[2] = { name: ' Soy milk ', price: '30', foodType: 'VEG', available: true };
    const sent = groupOf(withOption(draft), milk());
    expect(sent).toEqual({
      id: 'milk',
      name: 'Milk',
      required: true,
      min: 1,
      max: 1,
      options: [
        { id: 'dairy', name: 'Cow milk', price: 0, foodType: 'VEG', available: true },
        { id: 'oat', name: 'Oat milk', price: 40, foodType: 'VEG', available: true },
        { name: 'Soy milk', price: 30, foodType: 'VEG', available: true },
      ],
    });
  });

  it('a new group has no id; an optional one needs none', () => {
    const draft = { ...groupDraftOf(null), name: ' Sauce ', min: 3 };
    draft.options[0].name = 'Mint';
    expect(groupOf(draft, null)).toMatchObject({ name: 'Sauce', required: false, min: 0, max: 1 });
    expect('id' in groupOf(draft, null)).toBe(false);
  });
});

describe('a group in a list', () => {
  it('says the rule and the options', () => {
    expect(groupRuleText(milk())).toBe('Must choose 1');
    expect(groupRuleText(addons())).toBe('Up to 2, if wanted');
    expect(groupRuleText({ required: true, min: 1, max: 2 })).toBe('Must choose 1 to 2');
    expect(groupOptionsText(milk())).toBe('Dairy milk, Oat milk +₹\u00a040');
  });
});
