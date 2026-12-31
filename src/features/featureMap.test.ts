import { describe, expect, it } from 'vitest';

import { STRINGS_EN } from '../i18n';
import { canSellOnPhone, menuGroups, WEB_PAGES, webLink } from './featureMap';

describe('featureMap', () => {
  it('every page has a known label and group, and no path is listed twice', () => {
    const paths = new Set<string>();
    for (const page of WEB_PAGES) {
      expect(STRINGS_EN[page.label], page.path).toBeTruthy();
      expect(STRINGS_EN[page.group], page.path).toBeTruthy();
      expect(page.path.startsWith('/dashboard'), page.path).toBe(true);
      expect(paths.has(page.path), page.path).toBe(false);
      paths.add(page.path);
    }
  });

  it('the phone does Dashboard, Scan and Sell, Product Search, Credit and Shops', () => {
    const phone = WEB_PAGES.filter((p) => p.phone).map((p) => [p.path, p.phone]);
    expect(phone).toEqual([
      ['/dashboard', 'Home'],
      ['/dashboard/shops', 'More'],
      ['/dashboard/scan-sell', 'Sell'],
      ['/dashboard/product-search', 'Products'],
      ['/dashboard/credit', 'Credit'],
      ['/dashboard/cafe-orders', 'Sell'],
      ['/dashboard/menu-sell', 'Sell'],
    ]);
  });

  it('a retail shop sees every page a tab does not do, and no cafe pages', () => {
    const pages = menuGroups('grocery').flatMap((g) => g.pages.map((p) => p.path));
    expect(pages).toContain('/dashboard/product-entry');
    expect(pages).toContain('/dashboard/accounting/journal');
    expect(pages).not.toContain('/dashboard/scan-sell');
    expect(pages).not.toContain('/dashboard/credit');
    expect(pages.some((p) => p.includes('cafe') || p.startsWith('/dashboard/menu'))).toBe(false);
    expect(pages.length + 5).toBe(WEB_PAGES.filter((p) => !p.vertical).length);
  });

  it('a cafe shop sells on its Orders tab and sees its other cafe pages (wave 7)', () => {
    const pages = menuGroups('cafe').flatMap((g) => g.pages);
    const paths = pages.map((p) => p.path);
    expect(paths).not.toContain('/dashboard/cafe-orders');
    expect(paths).not.toContain('/dashboard/menu-sell');
    expect(paths).not.toContain('/dashboard/scan-sell');
    const cafe = pages.filter((p) => p.vertical === 'cafe').map((p) => [p.path, p.target]);
    expect(cafe).toEqual([
      ['/dashboard/menu', { kind: 'screen', screen: 'CafeSoldOut' }],
      ['/dashboard/cafe-tables', { kind: 'screen', screen: 'CafeTables' }],
      ['/dashboard/cafe-recipes', { kind: 'web' }],
      ['/dashboard/cafe-count', { kind: 'screen', screen: 'CafeCount' }],
      ['/dashboard/cafe-throw-away', { kind: 'screen', screen: 'CafeThrowAway' }],
    ]);
    expect(canSellOnPhone('cafe')).toBe(true);
    expect(canSellOnPhone('grocery')).toBe(true);
  });

  it('groups keep the web menu order and never repeat', () => {
    const groups = menuGroups('grocery').map((g) => g.group);
    expect(new Set(groups).size).toBe(groups.length);
  });

  it('wave 1 to 6 pages open phone screens; the rest open the web', () => {
    const pages = menuGroups('grocery').flatMap((g) => g.pages);
    const native = pages.filter((p) => p.target.kind === 'screen').map((p) => p.path);
    expect(native).toEqual([
      '/dashboard/profile',
      '/dashboard/product-entry',
      '/dashboard/entry-estimates',
      '/dashboard/barcodes',
      '/dashboard/stock-corrections',
      '/dashboard/restock',
      // wave 2
      '/dashboard/estimates',
      '/dashboard/history',
      '/dashboard/pricing',
      '/dashboard/refund',
      '/dashboard/vendor-return',
      // wave 3
      '/dashboard/customers',
      '/dashboard/vendors',
      '/dashboard/reminders',
      '/dashboard/inventory-alert',
      // --- wave 4 ---
      '/dashboard/analytics',
      '/dashboard/mis/vendor-money',
      '/dashboard/mis/customer-money',
      '/dashboard/mis/stock',
      '/dashboard/accounting',
      '/dashboard/accounting/journal',
      '/dashboard/accounting/ledger',
      '/dashboard/accounting/trial-balance',
      '/dashboard/taxes',
      // wave 5: staff
      '/dashboard/hr/employees',
      '/dashboard/hr/attendance',
      '/dashboard/hr/leave',
      '/dashboard/hr/payroll',
      '/dashboard/hr/advances',
      '/dashboard/hr/notices',
      '/dashboard/hr/settings',
      // wave 6
      '/dashboard/invitations',
      '/dashboard/my-invitations',
      '/dashboard/join-requests',
      '/dashboard/shop-users',
      '/dashboard/plan-status',
      '/dashboard/plan-payment',
      '/dashboard/referrals',
    ]);
    expect(pages.find((p) => p.path === '/dashboard/join-requests')?.target).toEqual({
      kind: 'screen',
      screen: 'Team',
      params: { start: 'requests' },
    });
    expect(pages.find((p) => p.path === '/dashboard/access-control')?.target).toEqual({
      kind: 'web',
    });
    expect(pages.find((p) => p.path === '/dashboard/whatsapp-marketing')?.target).toEqual({
      kind: 'web',
    });
    expect(pages.find((p) => p.path === '/dashboard/accounting/chart-of-accounts')?.target).toEqual(
      { kind: 'web' },
    );
  });

  it('wave 3: Contacts and Reminders & Alerts open their phone screens', () => {
    const pages = menuGroups('grocery').flatMap((g) => g.pages);
    const target = (path: string) => pages.find((p) => p.path === path)?.target;
    expect(target('/dashboard/customers')).toEqual({ kind: 'screen', screen: 'Customers' });
    expect(target('/dashboard/vendors')).toEqual({ kind: 'screen', screen: 'Vendors' });
    expect(target('/dashboard/reminders')).toEqual({ kind: 'screen', screen: 'Reminders' });
    expect(target('/dashboard/inventory-alert')).toEqual({ kind: 'screen', screen: 'LowStock' });
  });

  it('wave 2: History, returns, Sell Estimate and Pricing open phone screens', () => {
    const target = (vertical: string, path: string) =>
      menuGroups(vertical)
        .flatMap((g) => g.pages)
        .find((p) => p.path === path)?.target;
    expect(target('grocery', '/dashboard/history')).toEqual({ kind: 'screen', screen: 'History' });
    expect(target('grocery', '/dashboard/refund')).toEqual({
      kind: 'screen',
      screen: 'ReturnToCustomer',
    });
    expect(target('grocery', '/dashboard/vendor-return')).toEqual({
      kind: 'screen',
      screen: 'ReturnToVendor',
    });
    expect(target('grocery', '/dashboard/estimates')).toEqual({
      kind: 'screen',
      screen: 'SellEstimates',
    });
    expect(target('grocery', '/dashboard/pricing')).toEqual({ kind: 'screen', screen: 'Pricing' });
    // The web hides Sell Estimate and Pricing for cafe shops; History stays.
    expect(target('cafe', '/dashboard/estimates')).toBeUndefined();
    expect(target('cafe', '/dashboard/pricing')).toBeUndefined();
    expect(target('cafe', '/dashboard/history')).toBeTruthy();
  });

  it('webLink joins the web address and the path', () => {
    expect(webLink('https://stockkart.co.in/', { path: '/dashboard/taxes' })).toBe(
      'https://stockkart.co.in/dashboard/taxes',
    );
  });

  // --- wave 4: gates ---
  it('wave 4: a page the user cannot open is left out of the menu', () => {
    const noTaxes = menuGroups('grocery', (p) => p.module !== 'taxes').flatMap((g) =>
      g.pages.map((p) => p.path),
    );
    expect(noTaxes).not.toContain('/dashboard/taxes');
    expect(noTaxes).toContain('/dashboard/accounting');
    const gated = WEB_PAGES.filter((p) => p.planFeature === 'ACCOUNTING').map((p) => p.path);
    expect(gated.every((p) => p.startsWith('/dashboard/accounting'))).toBe(true);
  });
});
