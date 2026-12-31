import { describe, expect, it } from 'vitest';

import type { ShopAccess } from '../../api/contracts';
import { pageOpens, planAllows } from './reportAccess';

const cashier: ShopAccess = {
  role: 'CASHIER',
  owner: false,
  modules: { analytics: false, mis: true, accounting: true, taxes: false },
};

describe('reportAccess', () => {
  it('a page opens when its module is on', () => {
    expect(pageOpens({ module: 'mis' }, cashier, null)).toBe(true);
    expect(pageOpens({ module: 'analytics' }, cashier, null)).toBe(false);
    expect(pageOpens({ module: 'taxes' }, cashier, null)).toBe(false);
    expect(pageOpens({}, null, undefined)).toBe(true);
  });

  it('a gated page waits hidden until access loads', () => {
    expect(pageOpens({ module: 'mis' }, null, null)).toBe(false);
  });

  it('no modules map falls back to the owner', () => {
    expect(pageOpens({ module: 'mis' }, { role: 'OWNER', owner: true }, null)).toBe(true);
    expect(pageOpens({ module: 'mis' }, { role: 'CASHIER', owner: false }, null)).toBe(false);
  });

  it('accounting also needs the plan when the plan rules are enforced', () => {
    const gate = { module: 'accounting', planFeature: 'ACCOUNTING' as const };
    const enforced = { enforcement: 'ENFORCE' as const, features: ['CREDIT_BALANCE' as const] };
    expect(pageOpens(gate, cashier, enforced)).toBe(false);
    expect(pageOpens(gate, cashier, { ...enforced, features: ['ACCOUNTING' as const] })).toBe(true);
    expect(pageOpens(gate, cashier, { enforcement: 'LOG_ONLY', features: [] })).toBe(true);
    expect(pageOpens(gate, cashier, undefined)).toBe(false);
    expect(pageOpens(gate, cashier, null)).toBe(true);
    expect(planAllows('ACCOUNTING', null)).toBe(true);
  });
});
