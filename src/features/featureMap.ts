/**
 * Every page of the web app's menu, and whether it is on the phone or stays on the computer. This
 * is the one place that answers "where is feature X?": the More tab lists the computer pages from
 * here with a link to each, and a test checks every phone page names the tab it lives in.
 *
 * Source: the `nav.ts` file of each web package in inventory-platform (`core/*\/src/nav.ts`,
 * `plugins/cafe/src/nav.ts`), read Dec 2026. When the web adds, moves or renames a menu page,
 * change this list in the same change.
 */
import type { StringId } from '../i18n';

export type PhoneTab = 'Home' | 'Sell' | 'Products' | 'Credit' | 'More';

/** Phone screens a menu page opens (pushed over the tabs). */
export type PhoneScreen =
  // wave 3: contacts and reminders
  | 'Customers'
  | 'Vendors'
  | 'Reminders'
  | 'LowStock'
  // wave 1: stock
  | 'StockEntry'
  | 'EntryEstimates'
  | 'StockCorrections'
  | 'Barcodes'
  | 'Restock'
  // wave 6
  | 'Team'
  | 'MyInvitations'
  | 'MyPlan'
  | 'Referrals'
  | 'ShopProfile'
  // --- wave 2: sales ---
  | 'History'
  | 'ReturnToCustomer'
  | 'ReturnToVendor'
  | 'SellEstimates'
  | 'Pricing'
  // --- wave 4: reports and accounting ---
  | 'Analytics'
  | 'VendorMoney'
  | 'CustomerMoney'
  | 'StockValue'
  | 'Books'
  | 'Journal'
  | 'Ledger'
  | 'TrialBalance'
  | 'GstReturns'
  // wave 5: staff (HR for owners)
  | 'StaffPeople'
  | 'StaffToday'
  | 'StaffRequests'
  | 'StaffSalaries'
  | 'StaffAdvances'
  | 'StaffNotices'
  | 'StaffSettings'
  // --- wave 7: cafe ---
  | 'CafeSoldOut'
  | 'CafeTables'
  | 'CafeCount'
  | 'CafeThrowAway';

export interface WebPage {
  /** The web route, opened as `<WEB_URL><path>`. */
  path: string;
  /** The web menu label (a string id, so the text lives with every other text). */
  label: StringId;
  group: StringId;
  /** The tab that does this page's job on the phone. */
  phone?: PhoneTab;
  /** The phone screen that does this page's job (from More). */
  screen?: PhoneScreen;
  /** Params the screen opens with (Team's start tab). */
  screenParams?: Record<string, string>;
  /** Stays on the computer for good (layout editors, printer set-up): not waiting for a wave. */
  computerOnly?: boolean;
  /** Only shops of this vertical have the page (cafe pages). */
  vertical?: 'cafe';
  /** Shops of this vertical do not have the page (the web hides it for menu-billing shops). */
  notVertical?: 'cafe';
  /**
   * The `/shops/me/access` module the page's API needs (`modules.<name>`): off = 403, so the menu
   * hides the page, as the web does (`platform/shell/src/lib/accessNav.ts`).
   */
  module?: string;
  /** The plan feature the page's API needs (402 without it when the plan rules are enforced). */
  planFeature?: 'ACCOUNTING';
}

export const WEB_PAGES: readonly WebPage[] = [
  // Overview / dashboard
  { path: '/dashboard', label: 'web.dashboard', group: 'webGroup.overview', phone: 'Home' },
  { path: '/dashboard/shops', label: 'web.shops', group: 'webGroup.overview', phone: 'More' },
  {
    path: '/dashboard/profile',
    label: 'web.profile',
    group: 'webGroup.overview',
    screen: 'ShopProfile',
  },
  // Products & Sales
  { path: '/dashboard/scan-sell', label: 'web.scanSell', group: 'webGroup.sales', phone: 'Sell' },
  {
    path: '/dashboard/product-search',
    label: 'web.productSearch',
    group: 'webGroup.sales',
    phone: 'Products',
  },
  {
    path: '/dashboard/product-entry',
    label: 'web.productEntry',
    group: 'webGroup.sales',
    screen: 'StockEntry',
  },
  {
    path: '/dashboard/entry-estimates',
    label: 'web.entryEstimate',
    group: 'webGroup.sales',
    screen: 'EntryEstimates',
  },
  {
    path: '/dashboard/barcodes',
    label: 'web.barcodes',
    group: 'webGroup.sales',
    screen: 'Barcodes',
  },
  {
    path: '/dashboard/stock-corrections',
    label: 'web.stockCorrections',
    group: 'webGroup.sales',
    screen: 'StockCorrections',
  },
  { path: '/dashboard/restock', label: 'web.restock', group: 'webGroup.sales', screen: 'Restock' },
  // wave 2: sales (Sell Estimate and Pricing are hidden for cafe shops, `capabilityNav.ts`)
  {
    path: '/dashboard/estimates',
    label: 'web.sellEstimate',
    group: 'webGroup.sales',
    screen: 'SellEstimates',
    notVertical: 'cafe',
  },
  { path: '/dashboard/history', label: 'web.history', group: 'webGroup.sales', screen: 'History' },
  {
    path: '/dashboard/pricing',
    label: 'web.pricing',
    group: 'webGroup.sales',
    screen: 'Pricing',
    notVertical: 'cafe',
  },
  // Returns
  {
    path: '/dashboard/refund',
    label: 'web.returnToCustomer',
    group: 'webGroup.returns',
    screen: 'ReturnToCustomer',
  },
  {
    path: '/dashboard/vendor-return',
    label: 'web.returnToVendor',
    group: 'webGroup.returns',
    screen: 'ReturnToVendor',
  },
  // Credit
  { path: '/dashboard/credit', label: 'web.credit', group: 'webGroup.credit', phone: 'Credit' },
  // Contacts
  {
    path: '/dashboard/customers',
    label: 'web.customers',
    group: 'webGroup.contacts',
    screen: 'Customers',
  },
  {
    path: '/dashboard/vendors',
    label: 'web.vendors',
    group: 'webGroup.contacts',
    screen: 'Vendors',
  },
  // Reminders & Alerts
  {
    path: '/dashboard/reminders',
    label: 'web.reminders',
    group: 'webGroup.reminders',
    screen: 'Reminders',
  },
  {
    path: '/dashboard/inventory-alert',
    label: 'web.inventoryAlert',
    group: 'webGroup.reminders',
    screen: 'LowStock',
  },
  // Reports (wave 4)
  {
    path: '/dashboard/analytics',
    label: 'web.analytics',
    group: 'webGroup.reports',
    screen: 'Analytics',
    module: 'analytics',
  },
  {
    path: '/dashboard/mis/vendor-money',
    label: 'web.misVendor',
    group: 'webGroup.reports',
    screen: 'VendorMoney',
    module: 'mis',
  },
  {
    path: '/dashboard/mis/customer-money',
    label: 'web.misCustomer',
    group: 'webGroup.reports',
    screen: 'CustomerMoney',
    module: 'mis',
  },
  {
    path: '/dashboard/mis/stock',
    label: 'web.misStock',
    group: 'webGroup.reports',
    screen: 'StockValue',
    module: 'mis',
  },
  // Accounting & Taxes (wave 4)
  {
    path: '/dashboard/accounting',
    label: 'web.accounting',
    group: 'webGroup.accounting',
    screen: 'Books',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/journal',
    label: 'web.journal',
    group: 'webGroup.accounting',
    screen: 'Journal',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/ledger',
    label: 'web.ledger',
    group: 'webGroup.accounting',
    screen: 'Ledger',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/vendors',
    label: 'web.accountingVendors',
    group: 'webGroup.accounting',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/customers',
    label: 'web.accountingCustomers',
    group: 'webGroup.accounting',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/trial-balance',
    label: 'web.trialBalance',
    group: 'webGroup.accounting',
    screen: 'TrialBalance',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/chart-of-accounts',
    label: 'web.chartOfAccounts',
    group: 'webGroup.accounting',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/taxes',
    label: 'web.taxes',
    group: 'webGroup.accounting',
    screen: 'GstReturns',
    module: 'taxes',
  },
  // HR
  // HR (wave 5: every page has a phone screen; More also has one "Staff" entry for all of them)
  {
    path: '/dashboard/hr/employees',
    label: 'web.employees',
    group: 'webGroup.hr',
    screen: 'StaffPeople',
  },
  {
    path: '/dashboard/hr/attendance',
    label: 'web.attendance',
    group: 'webGroup.hr',
    screen: 'StaffToday',
  },
  {
    path: '/dashboard/hr/leave',
    label: 'web.leave',
    group: 'webGroup.hr',
    screen: 'StaffRequests',
  },
  {
    path: '/dashboard/hr/payroll',
    label: 'web.payroll',
    group: 'webGroup.hr',
    screen: 'StaffSalaries',
  },
  {
    path: '/dashboard/hr/advances',
    label: 'web.advances',
    group: 'webGroup.hr',
    screen: 'StaffAdvances',
  },
  {
    path: '/dashboard/hr/notices',
    label: 'web.notices',
    group: 'webGroup.hr',
    screen: 'StaffNotices',
  },
  {
    path: '/dashboard/hr/settings',
    label: 'web.hrSettings',
    group: 'webGroup.hr',
    screen: 'StaffSettings',
  },
  // Team & marketing (wave 6: one Team screen; My Invitations is also on the shop picker)
  {
    path: '/dashboard/invitations',
    label: 'web.invitations',
    group: 'webGroup.team',
    screen: 'Team',
    screenParams: { start: 'invites' },
  },
  {
    path: '/dashboard/my-invitations',
    label: 'web.myInvitations',
    group: 'webGroup.team',
    screen: 'MyInvitations',
  },
  {
    path: '/dashboard/join-requests',
    label: 'web.joinRequests',
    group: 'webGroup.team',
    screen: 'Team',
    screenParams: { start: 'requests' },
  },
  {
    path: '/dashboard/shop-users',
    label: 'web.shopUsers',
    group: 'webGroup.team',
    screen: 'Team',
    screenParams: { start: 'people' },
  },
  // Owner only on the web (a member × module grid): stays on the computer.
  {
    path: '/dashboard/access-control',
    label: 'web.accessControl',
    group: 'webGroup.team',
    computerOnly: true,
  },
  {
    path: '/dashboard/whatsapp-marketing',
    label: 'web.whatsappMarketing',
    group: 'webGroup.team',
  },
  // Plan & Billing
  { path: '/dashboard/plan-status', label: 'web.myPlan', group: 'webGroup.plan', screen: 'MyPlan' },
  {
    path: '/dashboard/plan-payment',
    label: 'web.planPayment',
    group: 'webGroup.plan',
    screen: 'MyPlan',
  },
  {
    path: '/dashboard/referrals',
    label: 'web.referrals',
    group: 'webGroup.plan',
    screen: 'Referrals',
  },
  // Cafe (wave 7: Dine In and Cafe Sell are the Orders tab; Recipes stays on the computer)
  {
    path: '/dashboard/cafe-orders',
    label: 'web.cafeDineIn',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    phone: 'Sell',
  },
  {
    path: '/dashboard/menu-sell',
    label: 'web.cafeSell',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    phone: 'Sell',
  },
  {
    path: '/dashboard/menu',
    label: 'web.cafeMenu',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    screen: 'CafeSoldOut',
  },
  {
    path: '/dashboard/cafe-tables',
    label: 'web.cafeTables',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    screen: 'CafeTables',
  },
  {
    path: '/dashboard/cafe-recipes',
    label: 'web.cafeRecipes',
    group: 'webGroup.cafe',
    vertical: 'cafe',
  },
  {
    path: '/dashboard/cafe-count',
    label: 'web.cafeCount',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    screen: 'CafeCount',
  },
  {
    path: '/dashboard/cafe-throw-away',
    label: 'web.cafeThrowAway',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    screen: 'CafeThrowAway',
  },
];

export type MenuTarget =
  | { kind: 'screen'; screen: PhoneScreen; params?: Record<string, string> }
  | { kind: 'web' };

export interface MenuGroup {
  group: StringId;
  pages: Array<WebPage & { target: MenuTarget }>;
}

/**
 * The More menu for a shop of `verticalId`: every web page in the web's groups and order, except
 * the ones a tab already does. A page with a phone screen opens it; the rest open the web (still
 * waiting for its wave, or computer-only). A cafe shop sells on its Orders tab (wave 7), so its
 * Scan and Sell, Dine In and Cafe Sell are not listed. `opens` (wave 4) leaves out pages this user
 * cannot open (a module or plan the server would refuse); without it every page is listed.
 */
export function menuGroups(
  verticalId: string,
  opens: (page: WebPage) => boolean = () => true,
): MenuGroup[] {
  const groups: MenuGroup[] = [];
  for (const page of WEB_PAGES) {
    if (page.vertical && page.vertical !== verticalId) continue;
    if (page.notVertical && page.notVertical === verticalId) continue;
    if (!opens(page)) continue;
    if (page.phone !== undefined) continue;
    const target: MenuTarget = page.screen
      ? page.screenParams
        ? { kind: 'screen', screen: page.screen, params: page.screenParams }
        : { kind: 'screen', screen: page.screen }
      : { kind: 'web' };
    const last = groups[groups.length - 1];
    const entry = { ...page, target };
    if (last && last.group === page.group) last.pages.push(entry);
    else groups.push({ group: page.group, pages: [entry] });
  }
  return groups;
}

/** A shop's vertical can sell on the phone: every one, cafe too since wave 7 (its Orders tab). */
export function canSellOnPhone(verticalId: string): boolean {
  return verticalId.trim() !== '';
}

/** `<web><path>` for a page. */
export function webLink(webUrl: string, page: Pick<WebPage, 'path'>): string {
  return `${webUrl.replace(/\/+$/, '')}${page.path}`;
}
