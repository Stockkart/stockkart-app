import { describe, expect, it } from 'vitest';

import type { LinkableLogin } from '../../../api/staffPeopleCalls';
import { emptyEmployeeForm } from '../employeeForm';
import { fillFromLogin, loginName, loginsFor, roleLabel, unlinkedLogins } from './logins';

const login = (userId: string, extra: Partial<LinkableLogin> = {}): LinkableLogin => ({
  userId,
  name: `Login ${userId}`,
  role: 'MANAGER',
  linkedEmployeeId: null,
  email: null,
  phone: null,
  ...extra,
});

const LOGINS = [
  login('me', { role: 'ADMIN' }),
  login('free'),
  login('mine', { linkedEmployeeId: 'e1' }),
  login('taken', { linkedEmployeeId: 'e2' }),
];

describe('logins', () => {
  it('offers free logins and the person’s own; the caller’s own only to the owner', () => {
    expect(loginsFor(LOGINS, 'e1', 'mine', 'me', false).map((l) => l.userId)).toEqual([
      'free',
      'mine',
    ]);
    expect(loginsFor(LOGINS, 'e1', 'mine', 'me', true).map((l) => l.userId)).toEqual([
      'me',
      'free',
      'mine',
    ]);
    // already linked to the caller's own login: it stays in the list so it can be seen and unlinked
    expect(loginsFor(LOGINS, 'e9', 'me', 'me', false).map((l) => l.userId)).toContain('me');
  });

  it('"Add from your team" offers only logins nobody is linked to', () => {
    expect(unlinkedLogins(LOGINS, 'me', false).map((l) => l.userId)).toEqual(['free']);
    expect(unlinkedLogins(LOGINS, 'me', true).map((l) => l.userId)).toEqual(['me', 'free']);
  });

  it('names a role in plain words, and a login without a name', () => {
    expect(roleLabel('MANAGER')).toBe('Manager');
    expect(roleLabel('cashier')).toBe('Cashier');
    expect(roleLabel('WORKER')).toBe('');
    expect(loginName(login('x', { name: ' ' }))).toBe('Unnamed login');
    expect(loginName(null)).toBe('Unnamed login');
  });

  it('a pick fills empty boxes, keeps what was typed, and a new pick replaces its own fill', () => {
    const ravi = login('r', { name: 'Ravi Kumar', phone: '9811100001', email: 'r@x.in' });
    const sita = login('s', { name: 'Sita Devi', role: 'CASHIER' });
    const typed = { ...emptyEmployeeForm('2026-12-31'), phone: '9000000000' };
    const first = fillFromLogin(typed, null, ravi);
    expect(first).toMatchObject({
      name: 'Ravi Kumar',
      phone: '9000000000',
      email: 'r@x.in',
      designation: 'Manager',
    });
    const second = fillFromLogin(first, ravi, sita);
    expect(second).toMatchObject({
      name: 'Sita Devi',
      phone: '9000000000',
      email: '',
      designation: 'Cashier',
    });
    expect(fillFromLogin(second, sita, null)).toMatchObject({ name: '', designation: '' });
  });
});
