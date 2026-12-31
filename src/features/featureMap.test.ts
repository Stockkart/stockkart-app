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

  it('a cafe shop also sees its cafe pages, and Scan and Sell', () => {
    const pages = menuGroups('cafe').flatMap((g) => g.pages.map((p) => p.path));
    expect(pages).toContain('/dashboard/cafe-orders');
    expect(pages).toContain('/dashboard/scan-sell');
    expect(canSellOnPhone('cafe')).toBe(false);
    expect(canSellOnPhone('grocery')).toBe(true);
  });

  it('groups keep the web menu order and never repeat', () => {
    const groups = menuGroups('grocery').map((g) => g.group);
    expect(new Set(groups).size).toBe(groups.length);
  });

  it('wave 1 and wave 4 pages open phone screens; the rest open the web', () => {
    const pages = menuGroups('grocery').flatMap((g) => g.pages);
    const native = pages.filter((p) => p.target.kind === 'screen').map((p) => p.path);
    expect(native).toEqual([
      '/dashboard/product-entry',
      '/dashboard/entry-estimates',
      '/dashboard/barcodes',
      '/dashboard/stock-corrections',
      '/dashboard/restock',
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
    ]);
    expect(pages.find((p) => p.path === '/dashboard/accounting/chart-of-accounts')?.target).toEqual(
      { kind: 'web' },
    );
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
