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

  it('wave 1 pages open phone screens; the rest open the web', () => {
    const pages = menuGroups('grocery').flatMap((g) => g.pages);
    const native = pages.filter((p) => p.target.kind === 'screen').map((p) => p.path);
    expect(native).toEqual([
      '/dashboard/product-entry',
      '/dashboard/entry-estimates',
      '/dashboard/barcodes',
      '/dashboard/stock-corrections',
      '/dashboard/restock',
    ]);
    expect(pages.find((p) => p.path === '/dashboard/taxes')?.target).toEqual({ kind: 'web' });
  });

  it('webLink joins the web address and the path', () => {
    expect(webLink('https://stockkart.co.in/', { path: '/dashboard/taxes' })).toBe(
      'https://stockkart.co.in/dashboard/taxes',
    );
  });
});
