import { describe, expect, it } from 'vitest';

import { ICON_NAMES } from '../components/Icon';
import { STRINGS_EN } from '../i18n';
import {
  canSellOnPhone,
  defaultShortcuts,
  entryTestId,
  MAX_SHORTCUTS,
  MENU_GROUPS,
  PHONE_ENTRIES,
  phoneMenu,
  searchMenu,
  TAB_ENTRIES,
  WEB_PAGES,
  webLink,
  type WebPage,
} from './featureMap';

const paths = (pages: readonly WebPage[]) => pages.map((p) => p.path);
const entryIds = (vertical: string, opens?: (page: WebPage) => boolean) =>
  phoneMenu(vertical, opens).entries.map((e) => e.id);
const found = (vertical: string, query: string) =>
  searchMenu(phoneMenu(vertical), query).entries.map((e) => e.id);

describe('featureMap: the web menu', () => {
  it('every page has a known label and group, and no path is listed twice', () => {
    const seen = new Set<string>();
    for (const page of WEB_PAGES) {
      expect(STRINGS_EN[page.label], page.path).toBeTruthy();
      expect(STRINGS_EN[page.group], page.path).toBeTruthy();
      expect(page.path.startsWith('/dashboard'), page.path).toBe(true);
      expect(seen.has(page.path), page.path).toBe(false);
      seen.add(page.path);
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
      // parity: search and products — a cafe's Ingredient Search is its Products tab
      ['/dashboard/manual-stock', 'Products'],
    ]);
  });

  it('webLink joins the web address and the path', () => {
    expect(webLink('https://stockkart.co.in/', { path: '/dashboard/taxes' })).toBe(
      'https://stockkart.co.in/dashboard/taxes',
    );
  });

  it('every vertical sells on the phone', () => {
    expect(canSellOnPhone('cafe')).toBe(true);
    expect(canSellOnPhone('grocery')).toBe(true);
  });
});

describe('featureMap: the phone menu', () => {
  it('every entry has a name, a known icon and group, and a unique id', () => {
    const ids = new Set<string>();
    const groups = new Set(MENU_GROUPS.map((g) => g.id));
    for (const entry of PHONE_ENTRIES) {
      expect(STRINGS_EN[entry.label], entry.id).toBeTruthy();
      if (entry.short) expect(STRINGS_EN[entry.short], entry.id).toBeTruthy();
      expect(ICON_NAMES, entry.id).toContain(entry.icon);
      if (entry.group) expect(groups.has(entry.group), entry.id).toBe(true);
      expect(ids.has(entry.id), entry.id).toBe(false);
      ids.add(entry.id);
      for (const word of entry.keywords ?? []) expect(word, entry.id).toBe(word.toLowerCase());
    }
    for (const group of MENU_GROUPS) expect(STRINGS_EN[group.label], group.id).toBeTruthy();
  });

  it('every web page is a tab, one phone entry, or a page that stays on the computer', () => {
    const owner = new Map<string, string>();
    for (const entry of PHONE_ENTRIES) {
      for (const path of entry.paths) {
        expect(owner.has(path), `${path} is in two entries`).toBe(false);
        owner.set(path, entry.id);
      }
    }
    const known = new Set(WEB_PAGES.map((p) => p.path));
    for (const path of owner.keys()) expect(known.has(path), path).toBe(true);
    for (const page of WEB_PAGES) {
      if (page.screen) expect(owner.has(page.path), `${page.path} has no entry`).toBe(true);
      else if (!page.phone) expect(owner.has(page.path), page.path).toBe(false);
    }
  });

  it('an entry for one web page opens that page’s screen', () => {
    const byPath = new Map(WEB_PAGES.map((p) => [p.path, p]));
    for (const entry of PHONE_ENTRIES) {
      if (entry.paths.length !== 1 || entry.target.kind !== 'screen') continue;
      const page = byPath.get(entry.paths[0]);
      if (page?.screen) expect(entry.target.screen, entry.id).toBe(page.screen);
    }
  });

  it('labels are the screens’ own titles, not the website’s menu names (audit S7)', () => {
    const label = (id: string) => {
      const entry = PHONE_ENTRIES.find((e) => e.id === id);
      return entry ? STRINGS_EN[entry.label] : undefined;
    };
    expect(label('addStock')).toBe('Add stock');
    expect(label('lowStock')).toBe('Low stock');
    expect(label('journal')).toBe('Entries');
    expect(label('gst')).toBe('GST returns');
    expect(label('team')).toBe('Team');
    expect(label('staff')).toBe('Staff');
  });

  it('a retail shop gets the phone groups in order, one Staff and one Team entry', () => {
    const menu = phoneMenu('grocery');
    expect(menu.groups.map((g) => g.id)).toEqual([
      'stock',
      'sales',
      'people',
      'money',
      'reports',
      'accounts',
      'staff',
      'team',
      'shop',
    ]);
    expect(menu.groups.find((g) => g.id === 'staff')?.entries.map((e) => e.id)).toEqual(['staff']);
    expect(menu.groups.find((g) => g.id === 'team')?.entries.map((e) => e.id)).toEqual([
      'team',
      'myInvitations',
      'myPlan',
      'referrals',
    ]);
    expect(menu.groups.find((g) => g.id === 'shop')?.entries.map((e) => e.id)).toEqual([
      'profile',
      'shopProfile',
    ]);
    // "All" is a shortcut only: offered in the chooser, not drawn in the Menu.
    expect(menu.entries.map((e) => e.id)).toContain('all');
    expect(menu.groups.flatMap((g) => g.entries).some((e) => e.id === 'all')).toBe(false);
  });

  it('pages that only open the website are one separate list', () => {
    expect(paths(phoneMenu('grocery').computer)).toEqual(['/dashboard/whatsapp-marketing']);
    // parity: cafe: Recipes has its own screen now.
    expect(paths(phoneMenu('cafe').computer)).not.toContain('/dashboard/cafe-recipes');
  });

  it('a cafe shop gets its cafe group first and no Sell estimates or Pricing (wave 7)', () => {
    const menu = phoneMenu('cafe');
    expect(menu.groups[0].id).toBe('cafe');
    expect(menu.groups[0].entries.map((e) => [e.id, e.target])).toEqual([
      ['cafeTables', { kind: 'screen', screen: 'CafeTables' }],
      ['cafeSoldOut', { kind: 'screen', screen: 'CafeSoldOut' }],
      ['cafeCount', { kind: 'screen', screen: 'CafeCount' }],
      ['cafeThrowAway', { kind: 'screen', screen: 'CafeThrowAway' }],
      // parity: cafe
      ['cafeRecipes', { kind: 'screen', screen: 'CafeRecipes' }],
    ]);
    const ids = entryIds('cafe');
    expect(ids).not.toContain('sellEstimates');
    expect(ids).not.toContain('pricing');
    expect(ids).toContain('history');
    expect(entryIds('grocery').some((id) => id.startsWith('cafe'))).toBe(false);
    expect(entryIds('grocery')).toContain('pricing');
  });

  it('wave 4: a page the user cannot open is left out', () => {
    const ids = entryIds('grocery', (p) => p.module !== 'taxes' && p.module !== 'analytics');
    expect(ids).not.toContain('gst');
    expect(ids).not.toContain('analytics');
    expect(ids).toContain('books');
    const noBooks = phoneMenu('grocery', (p) => p.planFeature !== 'ACCOUNTING');
    expect(noBooks.groups.find((g) => g.id === 'accounts')?.entries.map((e) => e.id)).toEqual([
      'gst',
    ]);
    expect(paths(noBooks.computer)).not.toContain('/dashboard/accounting/chart-of-accounts');
  });

  it('an entry’s test id is its first web page, as the old More rows had', () => {
    const id = (entry: string) => entryTestId(PHONE_ENTRIES.find((e) => e.id === entry)!);
    expect(id('addStock')).toBe('more-page-/dashboard/product-entry');
    expect(id('team')).toBe('more-page-/dashboard/shop-users');
    expect(id('myPlan')).toBe('more-page-/dashboard/plan-status');
    expect(id('staff')).toBe('more-page-/dashboard/hr/attendance');
    expect(id('all')).toBe('more-entry-all');
  });

  it('the usual shortcuts exist for the shop’s vertical and fit Home', () => {
    for (const vertical of ['grocery', 'cafe']) {
      const usual = defaultShortcuts(vertical);
      const ids = entryIds(vertical);
      expect(usual.length).toBe(MAX_SHORTCUTS);
      for (const id of usual) expect(ids, `${vertical} ${id}`).toContain(id);
      expect(usual[usual.length - 1]).toBe('all');
    }
    expect(defaultShortcuts('grocery').slice(0, 3)).toEqual(['addStock', 'history', 'customers']);
    expect(defaultShortcuts('cafe').slice(0, 4)).toEqual([
      'cafeTables',
      'cafeSoldOut',
      'cafeCount',
      'cafeThrowAway',
    ]);
  });
});

describe('featureMap: search', () => {
  it('finds a page by its phone name, from the start of any word', () => {
    expect(found('grocery', 'add')[0]).toBe('addStock');
    expect(found('grocery', 'low st')).toEqual(['lowStock']);
    expect(found('grocery', 'GST')[0]).toBe('gst');
    expect(found('grocery', '  ')).toEqual([]);
    expect(found('grocery', 'zzzqq')).toEqual([]);
  });

  it('finds a page by its old website name', () => {
    expect(found('grocery', 'product entry')).toEqual(['addStock']);
    expect(found('grocery', 'inventory alert')).toEqual(['lowStock']);
    expect(found('grocery', 'journal')).toEqual(['journal']);
    expect(found('grocery', 'taxes')).toEqual(['gst']);
    expect(found('grocery', 'shop users')).toEqual(['team']);
    expect(found('grocery', 'payroll')).toEqual(['staff']);
    expect(found('grocery', 'attendance')).toEqual(['staff']);
  });

  it('finds a page by everyday words', () => {
    expect(found('grocery', 'purchase')).toContain('addStock');
    expect(found('grocery', 'bill')).toEqual(expect.arrayContaining(['addStock', 'history']));
    expect(found('grocery', 'salary')).toEqual(['staff']);
    expect(found('grocery', 'supplier')).toContain('vendors');
    expect(found('grocery', 'sign out')).toEqual(['profile']);
    expect(found('grocery', 'dark')).toEqual(['profile']);
    expect(found('cafe', 'waste')).toEqual(['cafeThrowAway']);
    expect(found('cafe', 'menu')).toContain('cafeSoldOut');
  });

  it('a page whose own name matches comes before a keyword match', () => {
    const hits = found('grocery', 'stock');
    expect(hits.slice(0, 4).sort()).toEqual(['addStock', 'corrections', 'lowStock', 'stockValue']);
    expect(hits.indexOf('barcodes')).toBeGreaterThan(3);
  });

  it('only searches what the user can open, and lists matching computer pages apart', () => {
    const menu = phoneMenu('grocery', (p) => p.module !== 'taxes');
    expect(searchMenu(menu, 'gst').entries.map((e) => e.id)).not.toContain('gst');
    expect(paths(searchMenu(phoneMenu('grocery'), 'whatsapp').computer)).toEqual([
      '/dashboard/whatsapp-marketing',
    ]);
    // parity: reports. Chart of accounts is a phone screen now, found by name.
    expect(searchMenu(phoneMenu('grocery'), 'chart').entries.map((e) => e.id)).toEqual([
      'chartOfAccounts',
    ]);
    expect(paths(searchMenu(phoneMenu('grocery'), 'chart').computer)).toEqual([]);
    expect(searchMenu(phoneMenu('grocery'), 'profit').entries.map((e) => e.id)).toContain(
      'profitLoss',
    );
  });

  // --- parity: search and products ---
  it('finds the tabs by name, website name and everyday words, ahead of Menu pages', () => {
    expect(found('grocery', 'product search')).toEqual(['tabProducts']);
    expect(found('grocery', 'products')[0]).toBe('tabProducts');
    expect(found('grocery', 'sell')[0]).toBe('tabSell');
    expect(found('grocery', 'scan')).toContain('tabSell');
    expect(found('grocery', 'credit')[0]).toBe('tabCredit');
    expect(found('grocery', 'udhaar')[0]).toBe('tabCredit');
    expect(found('grocery', 'home')[0]).toBe('tabHome');
    expect(found('grocery', 'dashboard')).toContain('tabHome');
  });

  it('a cafe finds Ingredients and Orders in place of Products and Sell', () => {
    expect(found('cafe', 'ingredient search')).toEqual(['tabIngredients']);
    expect(found('cafe', 'product search')).toEqual(['tabIngredients']);
    expect(found('cafe', 'sell')).toContain('tabOrders');
    expect(found('cafe', 'sell')).not.toContain('tabSell');
    expect(found('grocery', 'ingredient')).not.toContain('tabIngredients');
  });

  it('tabs are search results only: never tiles, shortcuts or duplicates of a Menu page', () => {
    const menu = phoneMenu('grocery');
    const tabIds = (menu.tabs ?? []).map((e) => e.id);
    expect(tabIds).toEqual(['tabHome', 'tabSell', 'tabProducts', 'tabCredit']);
    expect(menu.entries.map((e) => e.id).filter((id) => tabIds.includes(id))).toEqual([]);
    const ids = new Set(PHONE_ENTRIES.map((e) => e.id));
    for (const entry of TAB_ENTRIES) {
      expect(ids.has(entry.id), entry.id).toBe(false);
      expect(entry.target.kind, entry.id).toBe('tab');
      expect(STRINGS_EN[entry.label], entry.id).toBeTruthy();
      expect(ICON_NAMES, entry.id).toContain(entry.icon);
      for (const word of entry.keywords ?? []) expect(word, entry.id).toBe(word.toLowerCase());
    }
  });
  // --- end parity: search and products ---
});
