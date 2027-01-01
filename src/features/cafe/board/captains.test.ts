import { describe, expect, it } from 'vitest';

import {
  CAPTAIN_MAX,
  captainInitials,
  captainLineText,
  captainList,
  sameCaptain,
} from './captains';

const choices = {
  people: [
    { name: 'Asha Rao', kind: 'EMPLOYEE' },
    { name: 'Owner Login', kind: 'LOGIN' },
    { name: 'Ravi Kumar', kind: 'EMPLOYEE' },
  ],
  recent: ['ravi kumar', 'Bhola', ' ', 'Owner Login', 'bhola'],
};

describe('captainList', () => {
  it('shows recent names as chips (once each, in the list spelling) and employees under them', () => {
    const list = captainList(choices, '');
    expect(list.recent).toEqual([
      { name: 'Ravi Kumar', kind: 'EMPLOYEE' },
      { name: 'Bhola', kind: null },
      { name: 'Owner Login', kind: 'LOGIN' },
    ]);
    expect(list.staff.map((e) => e.name)).toEqual(['Asha Rao', 'Ravi Kumar']);
    expect(list.typed).toBeNull();
  });

  it('while searching: matches with recent names first, no chips, and the new name offered', () => {
    const list = captainList(choices, ' ra');
    expect(list.recent).toEqual([]);
    expect(list.staff.map((e) => e.name)).toEqual(['Ravi Kumar', 'Asha Rao']);
    expect(list.typed).toBe('ra');
  });

  it('a listed or too long name is not offered as new', () => {
    expect(captainList(choices, 'BHOLA').typed).toBeNull();
    expect(captainList(choices, 'asha rao').typed).toBeNull();
    expect(captainList(choices, 'x'.repeat(CAPTAIN_MAX + 1)).typed).toBeNull();
    expect(captainList(choices, 'x'.repeat(CAPTAIN_MAX)).typed).toHaveLength(CAPTAIN_MAX);
  });

  it('works before the choices have loaded', () => {
    expect(captainList(null, 'Mo')).toEqual({ recent: [], staff: [], typed: 'Mo' });
  });
});

describe('captain words', () => {
  it('initials', () => {
    expect(captainInitials('Ravi Kumar')).toBe('RK');
    expect(captainInitials('bhola')).toBe('BH');
    expect(captainInitials('  ')).toBe('?');
  });

  it('the line on the card', () => {
    expect(captainLineText(' Ravi ')).toBe('Captain: Ravi');
    expect(captainLineText(null)).toBe('Pick captain');
  });

  it('compares names without case or outer spaces', () => {
    expect(sameCaptain(' ravi', 'Ravi ')).toBe(true);
    expect(sameCaptain('ravi', 'rav')).toBe(false);
  });
});
