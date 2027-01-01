/**
 * Every page of the web app's menu, and whether it is on the phone or stays on the computer. This
 * is the one place that answers "where is feature X?". `WEB_PAGES` is the web's menu as the web
 * has it; `PHONE_ENTRIES` (below) is the phone's own menu built on it: the names, groups, icons and
 * search words the Menu tab, Home's shortcuts and the shortcut chooser all read.
 *
 * Source: the `nav.ts` file of each web package in inventory-platform (`core/*\/src/nav.ts`,
 * `plugins/cafe/src/nav.ts`), read Dec 2026. When the web adds, moves or renames a menu page,
 * change this list in the same change.
 */
import type { IconName } from '../components/Icon';
import { t, type StringId } from '../i18n';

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
  | 'CafeThrowAway'
  // --- parity: reports (the block ends at the semicolon) ---
  | 'ProfitLoss'
  | 'BalanceSheet'
  | 'ChartOfAccounts'
  | 'CustomerAccounts'
  | 'VendorAccounts'
  // --- parity: cafe (the block ends at the semicolon) ---
  | 'CafeRecipes';

export interface WebPage {
  /** The web route, opened as `<WEB_URL><path>`. */
  path: string;
  /** The web menu label (a string id, so the text lives with every other text). */
  label: StringId;
  group: StringId;
  /** The tab that does this page's job on the phone. */
  phone?: PhoneTab;
  /** The phone screen that does this page's job (from the Menu). */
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
    screen: 'VendorAccounts',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/customers',
    label: 'web.accountingCustomers',
    group: 'webGroup.accounting',
    screen: 'CustomerAccounts',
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
    screen: 'ChartOfAccounts',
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
  // Owner only on the web (a member × module grid). Parity: on the phone it is Team → a person
  // (role and access switches, one member at a time).
  {
    path: '/dashboard/access-control',
    label: 'web.accessControl',
    group: 'webGroup.team',
    screen: 'Team',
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
  // Cafe (wave 7: Dine In and Cafe Sell are the Orders tab; parity: Recipes has its own screen)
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
    screen: 'CafeRecipes', // parity: cafe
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
  // --- parity: search and products ---
  // A cafe has Ingredient Search where other shops have Product Search (`plugins/cafe/src/nav.ts`):
  // the Products tab does it, with the cafe's wording.
  {
    path: '/dashboard/manual-stock',
    label: 'web.cafeIngredientSearch',
    group: 'webGroup.cafe',
    vertical: 'cafe',
    phone: 'Products',
  },
  // --- end parity: search and products ---
  // --- parity: reports --- (linked from the web's Accounting overview, not in its side menu)
  {
    path: '/dashboard/accounting/reports/profit-and-loss',
    label: 'web.profitLoss',
    group: 'webGroup.accounting',
    screen: 'ProfitLoss',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  {
    path: '/dashboard/accounting/reports/balance-sheet',
    label: 'web.balanceSheet',
    group: 'webGroup.accounting',
    screen: 'BalanceSheet',
    module: 'accounting',
    planFeature: 'ACCOUNTING',
  },
  // --- end parity: reports ---
];

// ---------------------------------------------------------------------------------------------
// The phone's own menu. One list drives the Menu tab (groups, icon grid, search), Home's shortcuts
// and the shortcut chooser, so a page has one name, one icon and one place everywhere.
// ---------------------------------------------------------------------------------------------

/** The Menu tab's groups, in the order they are drawn (a cafe's own group comes first). */
export type MenuGroupId =
  | 'cafe'
  | 'stock'
  | 'sales'
  | 'people'
  | 'money'
  | 'reports'
  | 'accounts'
  | 'staff'
  | 'team'
  | 'shop';

export const MENU_GROUPS: ReadonlyArray<{ id: MenuGroupId; label: StringId }> = [
  { id: 'cafe', label: 'menuGroup.cafe' },
  { id: 'stock', label: 'menuGroup.stock' },
  { id: 'sales', label: 'menuGroup.sales' },
  { id: 'people', label: 'menuGroup.people' },
  { id: 'money', label: 'menuGroup.money' },
  { id: 'reports', label: 'menuGroup.reports' },
  { id: 'accounts', label: 'menuGroup.accounts' },
  { id: 'staff', label: 'menuGroup.staff' },
  { id: 'team', label: 'menuGroup.team' },
  { id: 'shop', label: 'menuGroup.shop' },
];

/** Screens only the phone has (no web menu page of their own). */
export type EntryScreen = PhoneScreen | 'StaffHome' | 'Profile';

export type EntryTarget =
  | { kind: 'screen'; screen: EntryScreen; params?: Record<string, string> }
  | { kind: 'tab'; tab: PhoneTab };

/** One page of the phone's menu. */
export interface PhoneEntry {
  /** Stable key: saved in the phone's shortcut list, so never rename one. */
  id: string;
  /** The title the screen itself shows, so the menu and the screen use one name. */
  label: StringId;
  /** A shorter name for a Home shortcut tile, where the title would not fit in a quarter row. */
  short?: StringId;
  icon: IconName;
  /** The Menu group; none for an entry that is only a shortcut ("All"). */
  group?: MenuGroupId;
  target: EntryTarget;
  /**
   * The web pages this entry does (`WEB_PAGES` paths). Their gates decide whether the user can
   * open it, their web names are searched, and the first one is the entry's test id
   * (`more-page-<path>`).
   */
  paths: readonly string[];
  /** Everyday words a shopkeeper may type in the search box, lower case. */
  keywords?: readonly string[];
}

const screen = (name: EntryScreen): EntryTarget => ({ kind: 'screen', screen: name });

export const PHONE_ENTRIES: readonly PhoneEntry[] = [
  // Cafe
  {
    id: 'cafeTables',
    label: 'cafe.tablesTitle',
    icon: 'table',
    group: 'cafe',
    target: screen('CafeTables'),
    paths: ['/dashboard/cafe-tables'],
    keywords: ['qr', 'seat', 'dine in'],
  },
  {
    id: 'cafeSoldOut',
    label: 'more.cafeSoldOut',
    icon: 'dish',
    group: 'cafe',
    target: screen('CafeSoldOut'),
    paths: ['/dashboard/menu'],
    keywords: [
      'menu',
      'dish',
      'dishes',
      'food',
      'item',
      'on sale',
      'finished',
      // parity: cafe
      'sold out',
      'price',
      'section',
      'portion',
      'extras',
      'photo',
    ],
  },
  {
    id: 'cafeCount',
    label: 'cafe.countTitle',
    icon: 'count',
    group: 'cafe',
    target: screen('CafeCount'),
    paths: ['/dashboard/cafe-count'],
    keywords: ['ingredient', 'closing', 'stock take', 'counting'],
  },
  {
    id: 'cafeThrowAway',
    label: 'web.cafeThrowAway',
    icon: 'waste',
    group: 'cafe',
    target: screen('CafeThrowAway'),
    paths: ['/dashboard/cafe-throw-away'],
    keywords: ['waste', 'wastage', 'spoiled', 'spoilt', 'expired', 'damage'],
  },
  // Stock
  {
    id: 'addStock',
    label: 'stock.title',
    icon: 'addStock',
    group: 'stock',
    target: screen('StockEntry'),
    paths: ['/dashboard/product-entry'],
    keywords: ['purchase', 'bill', 'buy', 'new product', 'add product', 'vendor bill', 'inward'],
  },
  {
    id: 'lowStock',
    label: 'lowStock.title',
    icon: 'warning',
    group: 'stock',
    target: screen('LowStock'),
    paths: ['/dashboard/inventory-alert'],
    keywords: ['alert', 'running low', 'finishing', 'out of stock', 'reorder'],
  },
  {
    id: 'restock',
    label: 'restock.title',
    icon: 'refresh',
    group: 'stock',
    target: screen('Restock'),
    paths: ['/dashboard/restock'],
    keywords: ['reorder', 'order list', 'buy again', 'refill'],
  },
  {
    id: 'corrections',
    label: 'corrections.title',
    short: 'more.shortCorrections',
    icon: 'count',
    group: 'stock',
    target: screen('StockCorrections'),
    paths: ['/dashboard/stock-corrections'],
    keywords: ['count', 'adjust', 'wrong stock', 'damage', 'audit', 'fix stock'],
  },
  {
    id: 'barcodes',
    label: 'barcodes.title',
    icon: 'barcode',
    group: 'stock',
    target: screen('Barcodes'),
    paths: ['/dashboard/barcodes'],
    keywords: ['label', 'sticker', 'print', 'scan', 'code'],
  },
  {
    id: 'entryEstimates',
    label: 'estimates.title',
    icon: 'document',
    group: 'stock',
    target: screen('EntryEstimates'),
    paths: ['/dashboard/entry-estimates'],
    keywords: ['purchase estimate', 'draft', 'saved entry', 'unfinished'],
  },
  // Sales and returns
  {
    id: 'history',
    label: 'history.title',
    icon: 'history',
    group: 'sales',
    target: screen('History'),
    paths: ['/dashboard/history'],
    keywords: ['bill', 'bills', 'invoice', 'old bill', 'sales', 'purchases', 'receipt', 'reprint'],
  },
  {
    id: 'returnCustomer',
    label: 'web.returnToCustomer',
    short: 'more.shortReturns',
    icon: 'returns',
    group: 'sales',
    target: screen('ReturnToCustomer'),
    paths: ['/dashboard/refund'],
    keywords: ['refund', 'returns', 'credit note', 'exchange', 'take back'],
  },
  {
    id: 'returnVendor',
    label: 'web.returnToVendor',
    icon: 'returns',
    group: 'sales',
    target: screen('ReturnToVendor'),
    paths: ['/dashboard/vendor-return'],
    keywords: ['returns', 'debit note', 'purchase return', 'send back', 'supplier'],
  },
  {
    id: 'sellEstimates',
    label: 'sellEstimates.title',
    icon: 'document',
    group: 'sales',
    target: screen('SellEstimates'),
    paths: ['/dashboard/estimates'],
    keywords: ['quotation', 'quote', 'proforma', 'estimate', 'gst bill', 'convert', 'invoice'],
  },
  {
    id: 'pricing',
    label: 'pricing.title',
    icon: 'price',
    group: 'sales',
    target: screen('Pricing'),
    paths: ['/dashboard/pricing'],
    keywords: ['price', 'mrp', 'rate', 'margin', 'selling price', 'discount', 'gst', 'wholesale'],
  },
  // People
  {
    id: 'customers',
    label: 'customers.title',
    icon: 'person',
    group: 'people',
    target: screen('Customers'),
    paths: ['/dashboard/customers'],
    keywords: ['buyer', 'party', 'contact', 'phone'],
  },
  {
    id: 'vendors',
    label: 'vendors.title',
    icon: 'vendor',
    group: 'people',
    target: screen('Vendors'),
    paths: ['/dashboard/vendors'],
    keywords: ['supplier', 'distributor', 'wholesaler', 'party', 'pay vendor'],
  },
  {
    id: 'reminders',
    label: 'reminders.title',
    icon: 'bell',
    group: 'people',
    target: screen('Reminders'),
    paths: ['/dashboard/reminders'],
    keywords: ['follow up', 'expiry', 'note', 'remember', 'alert'],
  },
  // Money
  {
    id: 'customerMoney',
    label: 'mis.customerTitle',
    icon: 'credit',
    group: 'money',
    target: screen('CustomerMoney'),
    paths: ['/dashboard/mis/customer-money'],
    keywords: [
      'mis',
      'report',
      'reports',
      'customer money',
      'udhaar',
      'udhar',
      'credit',
      'due',
      'owes',
      'collection',
      'receivable',
    ],
  },
  {
    id: 'vendorMoney',
    label: 'mis.vendorTitle',
    icon: 'payment',
    group: 'money',
    target: screen('VendorMoney'),
    paths: ['/dashboard/mis/vendor-money'],
    keywords: [
      'mis',
      'report',
      'reports',
      'vendor money',
      'payable',
      'due',
      'outstanding',
      'supplier',
      'paid',
    ],
  },
  // Reports
  {
    id: 'analytics',
    label: 'analytics.title',
    icon: 'trend',
    group: 'reports',
    target: screen('Analytics'),
    paths: ['/dashboard/analytics'],
    keywords: ['report', 'reports', 'sales report', 'profit', 'top products', 'best seller'],
  },
  {
    id: 'stockValue',
    label: 'mis.stockTitle',
    icon: 'products',
    group: 'money',
    target: screen('StockValue'),
    paths: ['/dashboard/mis/stock'],
    keywords: [
      'mis',
      'report',
      'reports',
      'stock value',
      'inventory value',
      'valuation',
      'stock report',
    ],
  },
  // Accounts and GST
  {
    id: 'books',
    label: 'books.title',
    icon: 'credit',
    group: 'accounts',
    target: screen('Books'),
    paths: ['/dashboard/accounting'],
    keywords: ['accounting', 'accounts', 'books', 'profit', 'loss', 'balance'],
  },
  {
    id: 'journal',
    label: 'books.entries',
    icon: 'count',
    group: 'accounts',
    target: screen('Journal'),
    paths: ['/dashboard/accounting/journal'],
    keywords: ['accounting', 'entries', 'voucher', 'transactions', 'day book'],
  },
  {
    id: 'ledger',
    label: 'books.ledger',
    icon: 'document',
    group: 'accounts',
    target: screen('Ledger'),
    paths: ['/dashboard/accounting/ledger'],
    keywords: ['accounting', 'account', 'statement', 'khata'],
  },
  {
    id: 'trialBalance',
    label: 'books.trialBalance',
    icon: 'approved',
    group: 'accounts',
    target: screen('TrialBalance'),
    paths: ['/dashboard/accounting/trial-balance'],
    keywords: ['accounting', 'debit', 'credit', 'closing'],
  },
  {
    id: 'gst',
    label: 'gst.title',
    icon: 'receipt',
    group: 'accounts',
    target: screen('GstReturns'),
    paths: ['/dashboard/taxes'],
    keywords: ['gst', 'tax', 'gstr', 'gstr1', 'gstr3b', 'filing', 'hsn'],
  },
  // Staff: one entry, the hub, for every HR page
  {
    id: 'staff',
    label: 'staff.title',
    icon: 'staff',
    group: 'staff',
    target: screen('StaffHome'),
    paths: [
      '/dashboard/hr/attendance',
      '/dashboard/hr/employees',
      '/dashboard/hr/leave',
      '/dashboard/hr/payroll',
      '/dashboard/hr/advances',
      '/dashboard/hr/notices',
      '/dashboard/hr/settings',
    ],
    keywords: [
      'hr',
      'salary',
      'salaries',
      'payslip',
      'present',
      'absent',
      'holiday',
      'workers',
      'helper',
      'today',
      'requests',
      'people',
      // --- parity: staff ---
      'leave',
      'register',
      'month',
      'shift',
      'shifts',
      'advance',
      'bonus',
      'overtime',
      'pf',
      'esi',
      'pair phone',
      'attendance app',
      'notice',
      // --- end parity: staff ---
    ],
  },
  // Team and plan: one Team entry for the three web pages that open it
  {
    id: 'team',
    label: 'team.title',
    icon: 'invite',
    group: 'team',
    target: screen('Team'),
    paths: [
      '/dashboard/shop-users',
      '/dashboard/invitations',
      '/dashboard/join-requests',
      '/dashboard/access-control',
    ],
    keywords: [
      'invite',
      'cashier',
      'manager',
      'role',
      'members',
      'login',
      'add user',
      'access',
      'permissions',
      'change role',
    ],
  },
  {
    id: 'myInvitations',
    label: 'myInvites.title',
    icon: 'mail',
    group: 'team',
    target: screen('MyInvitations'),
    paths: ['/dashboard/my-invitations'],
    keywords: ['invite', 'join a shop', 'another shop'],
  },
  {
    id: 'myPlan',
    label: 'plan.title',
    icon: 'plan',
    group: 'team',
    target: screen('MyPlan'),
    paths: ['/dashboard/plan-status', '/dashboard/plan-payment'],
    keywords: [
      'subscription',
      'renew',
      'upgrade',
      'billing',
      'recharge',
      'pay',
      'receipt',
      'past payments',
      'add-ons',
    ],
  },
  {
    id: 'referrals',
    label: 'referrals.title',
    icon: 'gift',
    group: 'team',
    target: screen('Referrals'),
    paths: ['/dashboard/referrals'],
    keywords: ['refer', 'reward', 'earn', 'code', 'friend'],
  },
  // Shop
  {
    id: 'profile',
    label: 'account.title',
    icon: 'person',
    group: 'shop',
    target: screen('Profile'),
    paths: ['/dashboard/shops'],
    keywords: [
      'switch shop',
      'change shop',
      'theme',
      'dark',
      'light',
      'sign out',
      'log out',
      'logout',
      'account',
      'version',
      'settings',
      'password',
      'my name',
      'my phone',
    ],
  },
  {
    id: 'shopProfile',
    label: 'profile.title',
    icon: 'store',
    group: 'shop',
    target: screen('ShopProfile'),
    paths: ['/dashboard/profile'],
    keywords: [
      'address',
      'gstin',
      'shop name',
      'logo',
      'invoice details',
      'settings',
      'printed bills',
      'printer',
      'bill footer',
      'terms',
      'invoice settings',
    ],
  },
  // Only a Home shortcut: the whole Menu.
  {
    id: 'all',
    label: 'home.shortcutAll',
    icon: 'more',
    target: { kind: 'tab', tab: 'More' },
    paths: [],
  },
  // --- parity: reports ---
  {
    id: 'profitLoss',
    label: 'books.profitLoss',
    icon: 'trend',
    group: 'accounts',
    target: screen('ProfitLoss'),
    paths: ['/dashboard/accounting/reports/profit-and-loss'],
    keywords: ['accounting', 'p&l', 'income', 'expenses', 'net profit', 'loss'],
  },
  {
    id: 'balanceSheet',
    label: 'books.balanceSheet',
    icon: 'credit',
    group: 'accounts',
    target: screen('BalanceSheet'),
    paths: ['/dashboard/accounting/reports/balance-sheet'],
    keywords: ['accounting', 'assets', 'liabilities', 'equity', 'capital'],
  },
  {
    id: 'customerAccounts',
    label: 'books.partyCustomers',
    icon: 'person',
    group: 'accounts',
    target: screen('CustomerAccounts'),
    paths: ['/dashboard/accounting/customers'],
    keywords: ['accounting', 'debtors', 'receivable', 'statement', 'khata'],
  },
  {
    id: 'vendorAccounts',
    label: 'books.partyVendors',
    icon: 'vendor',
    group: 'accounts',
    target: screen('VendorAccounts'),
    paths: ['/dashboard/accounting/vendors'],
    keywords: ['accounting', 'creditors', 'payable', 'statement', 'supplier'],
  },
  {
    id: 'chartOfAccounts',
    label: 'accounts.title',
    icon: 'document',
    group: 'accounts',
    target: screen('ChartOfAccounts'),
    paths: ['/dashboard/accounting/chart-of-accounts'],
    keywords: ['accounting', 'account', 'heads', 'add account', 'expense head'],
  },
  // --- end parity: reports ---
  // --- parity: cafe ---
  // "Menu" stays the one `cafeSoldOut` entry above (its id is saved in shortcuts): it opens the
  // menu editor for the owner and managers, and the sold-out list for everyone else.
  {
    id: 'cafeRecipes',
    label: 'recipes.title',
    icon: 'kitchen',
    group: 'cafe',
    target: screen('CafeRecipes'),
    paths: ['/dashboard/cafe-recipes'],
    keywords: ['ingredient', 'ingredients', 'portion', 'uses', 'stock per plate', 'suggestion'],
  },
  // --- end parity: cafe ---
];

/** The most shortcuts Home shows. */
export const MAX_SHORTCUTS = 8;

const RETAIL_SHORTCUTS = [
  'addStock',
  'history',
  'customers',
  'vendors',
  'staff',
  'analytics',
  'returnCustomer',
  'all',
];
const CAFE_SHORTCUTS = [
  'cafeTables',
  'cafeSoldOut',
  'cafeCount',
  'cafeThrowAway',
  'addStock',
  'history',
  'staff',
  'all',
];

/** The shortcuts a shop starts with (entry ids), before the user chooses their own. */
export function defaultShortcuts(verticalId: string): readonly string[] {
  return verticalId === 'cafe' ? CAFE_SHORTCUTS : RETAIL_SHORTCUTS;
}

const PAGE_BY_PATH: ReadonlyMap<string, WebPage> = new Map(WEB_PAGES.map((p) => [p.path, p]));

function pageShown(page: WebPage, verticalId: string, opens: (page: WebPage) => boolean): boolean {
  if (page.vertical && page.vertical !== verticalId) return false;
  if (page.notVertical && page.notVertical === verticalId) return false;
  return opens(page);
}

/** An entry is offered when the shop has, and the user can open, at least one of its pages. */
function entryShown(
  entry: PhoneEntry,
  verticalId: string,
  opens: (page: WebPage) => boolean,
): boolean {
  if (entry.paths.length === 0) return true;
  return entry.paths.some((path) => {
    const page = PAGE_BY_PATH.get(path);
    return page !== undefined && pageShown(page, verticalId, opens);
  });
}

export interface PhoneMenuGroup {
  id: MenuGroupId;
  label: StringId;
  entries: PhoneEntry[];
}

export interface PhoneMenu {
  /** The groups that have at least one page, in menu order. */
  groups: PhoneMenuGroup[];
  /** Pages that only open the website, for the one "On the computer" group. */
  computer: WebPage[];
  /** Every entry the user can open, Menu pages first and then "All": the shortcut choices. */
  entries: PhoneEntry[];
  /** parity: search and products — the tabs, found by the Menu's search only (never tiles). */
  tabs?: PhoneEntry[];
}

/**
 * The phone's menu for a shop of `verticalId`. `opens` leaves out pages this user cannot open (a
 * module or plan the server would refuse, `reportAccess.pageOpens`); without it every page of the
 * shop's vertical is listed.
 */
export function phoneMenu(
  verticalId: string,
  opens: (page: WebPage) => boolean = () => true,
): PhoneMenu {
  const entries = PHONE_ENTRIES.filter((entry) => entryShown(entry, verticalId, opens));
  const groups = MENU_GROUPS.map((group) => ({
    ...group,
    entries: entries.filter((entry) => entry.group === group.id),
  })).filter((group) => group.entries.length > 0);
  const computer = WEB_PAGES.filter(
    (page) => page.phone === undefined && !page.screen && pageShown(page, verticalId, opens),
  );
  return { groups, computer, entries, tabs: tabEntries(verticalId) };
}

/** The test id of an entry's tile: its first web page, as the old More rows had. */
export function entryTestId(entry: PhoneEntry): string {
  return entry.paths.length > 0 ? `more-page-${entry.paths[0]}` : `more-entry-${entry.id}`;
}

/** The words of a search text: lower case, split on spaces and punctuation. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
}

export interface MenuSearch {
  entries: PhoneEntry[];
  computer: WebPage[];
}

/**
 * The pages of `menu` that match what is typed. Every typed word must start a word of the page's
 * phone name, its old website name, its group or one of its keywords ("sal" finds Staff through
 * "salary"; "gst" finds GST returns). Pages whose own name matches come first, then the old
 * website name, then keywords, then pages that only match through their group ("stock" lists the
 * Stock group).
 */
export function searchMenu(menu: PhoneMenu, query: string): MenuSearch {
  const typed = words(query);
  if (typed.length === 0) return { entries: [], computer: [] };
  const hits = (haystack: string[]) =>
    typed.every((word) => haystack.some((have) => have.startsWith(word)));
  const ranked: Array<{ entry: PhoneEntry; rank: number }> = [];
  // parity: search and products — a tab is found by its name, its website name ("product
  // search") and its everyday words; at the same rank it comes before a Menu page.
  for (const entry of menu.tabs ?? []) {
    const name = words(t(entry.label));
    const web = entry.paths.flatMap((path) => {
      const page = PAGE_BY_PATH.get(path);
      return page ? words(t(page.label)) : [];
    });
    if (hits(name)) ranked.push({ entry, rank: 0 });
    else if (hits([...name, ...web])) ranked.push({ entry, rank: 1 });
    else if (hits([...name, ...web, ...(entry.keywords ?? []).flatMap(words)])) {
      ranked.push({ entry, rank: 2 });
    }
  }
  for (const group of menu.groups) {
    for (const entry of group.entries) {
      const name = words(`${t(entry.label)} ${entry.short ? t(entry.short) : ''}`);
      const web = entry.paths.flatMap((path) => {
        const page = PAGE_BY_PATH.get(path);
        return page ? words(t(page.label)) : [];
      });
      const known = [...name, ...web, ...(entry.keywords ?? []).flatMap(words)];
      if (hits(name)) ranked.push({ entry, rank: 0 });
      else if (hits([...name, ...web])) ranked.push({ entry, rank: 1 });
      else if (hits(known)) ranked.push({ entry, rank: 2 });
      else if (hits([...known, ...words(t(group.label))])) ranked.push({ entry, rank: 3 });
    }
  }
  ranked.sort((a, b) => a.rank - b.rank);
  return {
    entries: ranked.map((hit) => hit.entry),
    computer: menu.computer.filter((page) => hits(words(t(page.label)))),
  };
}

/** A shop's vertical can sell on the phone: every one, cafe too since wave 7 (its Orders tab). */
export function canSellOnPhone(verticalId: string): boolean {
  return verticalId.trim() !== '';
}

/** `<web><path>` for a page. */
export function webLink(webUrl: string, page: Pick<WebPage, 'path'>): string {
  return `${webUrl.replace(/\/+$/, '')}${page.path}`;
}

// --- parity: search and products ---
/** A tab as a Menu search result; `vertical` / `notVertical` as on a web page. */
export interface TabEntry extends PhoneEntry {
  vertical?: 'cafe';
  notVertical?: 'cafe';
}

/**
 * The bottom tabs as things the Menu's search can find: typing "product search", "sell",
 * "credit" or "home" shows the tab and a tap jumps to it. They are never tiles or shortcuts (the
 * tabs are always on screen); a cafe gets Orders and Ingredients in place of Sell and Products.
 */
export const TAB_ENTRIES: readonly TabEntry[] = [
  {
    id: 'tabHome',
    label: 'tab.home',
    icon: 'home',
    target: { kind: 'tab', tab: 'Home' },
    paths: ['/dashboard'],
    keywords: ['today', 'sales today', 'overview', 'summary', 'start'],
  },
  {
    id: 'tabSell',
    label: 'tab.sell',
    icon: 'sell',
    target: { kind: 'tab', tab: 'Sell' },
    paths: ['/dashboard/scan-sell'],
    keywords: ['bill', 'billing', 'new bill', 'counter', 'cart', 'checkout', 'invoice'],
    notVertical: 'cafe',
  },
  {
    id: 'tabOrders',
    label: 'tab.orders',
    icon: 'sell',
    target: { kind: 'tab', tab: 'Sell' },
    paths: ['/dashboard/cafe-orders', '/dashboard/menu-sell'],
    keywords: ['sell', 'bill', 'billing', 'counter', 'kitchen', 'kot', 'take away'],
    vertical: 'cafe',
  },
  {
    id: 'tabProducts',
    label: 'tab.products',
    icon: 'products',
    target: { kind: 'tab', tab: 'Products' },
    paths: ['/dashboard/product-search'],
    keywords: ['find', 'item', 'items', 'lookup', 'price check', 'barcode', 'batch', 'expiry'],
    notVertical: 'cafe',
  },
  {
    id: 'tabIngredients',
    // The screen's title; the tab itself reads "Stock" (the longer word does not fit a tab).
    label: 'products.ingredientsTitle',
    icon: 'products',
    target: { kind: 'tab', tab: 'Products' },
    paths: ['/dashboard/manual-stock'],
    keywords: ['stock', 'products', 'product search', 'find', 'item', 'items', 'raw material'],
    vertical: 'cafe',
  },
  {
    id: 'tabCredit',
    label: 'tab.credit',
    icon: 'credit',
    target: { kind: 'tab', tab: 'Credit' },
    paths: ['/dashboard/credit'],
    keywords: ['udhaar', 'udhar', 'khata', 'owe', 'owes', 'dues', 'due', 'collect'],
  },
];

/** The tabs a shop of `verticalId` has, as search results. */
export function tabEntries(verticalId: string): PhoneEntry[] {
  return TAB_ENTRIES.filter(
    (entry) =>
      !(entry.vertical && entry.vertical !== verticalId) &&
      !(entry.notVertical && entry.notVertical === verticalId),
  );
}
// --- end parity: search and products ---
