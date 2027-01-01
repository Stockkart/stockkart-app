/**
 * The app's screens and their params. Signed in, the root stack holds the bottom tabs (`Main`) and
 * the screens pushed over them; signed out it holds Sign in. Which set is mounted comes from the
 * session state (`RootNavigator`), the React Navigation auth-flow pattern.
 */
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type {
  CreditAccount,
  CustomerFull,
  InventoryItem,
  LotDetail,
  ReminderRow,
  SaleSummary,
  VendorBill,
  VendorBillSummary,
  VendorFull,
} from '../api/contracts';
import type { CountBill } from '../features/sales/countBill';
import type { AnalyticsKind } from '../features/reports/analyticsView';
import type { Period } from '../lib/reportPeriod';

export type TabParams = {
  Home: undefined;
  /** `query` puts text in the search box (a scan with several matches); `nonce` re-runs it. */
  Sell: { query?: string; nonce?: number } | undefined;
  Products: undefined;
  Credit: undefined;
  /** The Menu tab (every other page, with search). The route keeps its first name. */
  More: undefined;
};

export type RootParams = {
  Main: NavigatorScreenParams<TabParams> | undefined;
  Scanner: undefined;
  Customer: undefined;
  Pay: undefined;
  Done: undefined;
  /** From a search row (`item` is drawn at once, then refreshed) or a low-stock row (`id`). */
  ProductDetail: { item: InventoryItem } | { id: string };
  CreditDetail: { account: CreditAccount };
  RecordPayment: { account: CreditAccount };
  // --- wave 3: contacts and reminders ---
  Customers: undefined;
  /** Drawn from the row it was opened from (there is no `GET /customers/{id}`). */
  CustomerDetail: { customer: CustomerFull };
  /** New customer without params; editing with the customer. */
  CustomerForm: { customer?: CustomerFull } | undefined;
  Vendors: undefined;
  /** `name` is drawn while the vendor loads. */
  VendorDetail: { vendorId: string; name?: string };
  VendorForm: { vendor?: VendorFull } | undefined;
  Reminders: undefined;
  ReminderDetail: { reminder: ReminderRow };
  ReminderForm: { reminder?: ReminderRow } | undefined;
  LowStock: undefined;
  // --- end wave 3 ---
  /** The stock entry being typed (a new one starts from the Products tab or More). */
  StockEntry: undefined;
  /** One line of the stock entry, by its local key. */
  StockLine: { key: string };
  VendorPicker: undefined;
  EntryEstimates: undefined;
  /** From a purchase bill's "Count this bill": its batches start on the count list. */
  StockCorrections: { bill?: CountBill } | undefined;
  Barcodes: undefined;
  Restock: undefined;
  // --- wave 6: team, plan and profile ---
  /** `start` opens that tab when the user may see it (from Shop Users / Invitations / Join Requests). */
  Team: { start?: 'people' | 'invites' | 'requests' } | undefined;
  Invite: undefined;
  MyInvitations: undefined;
  MyPlan: undefined;
  PlanFeatures: undefined;
  Referrals: undefined;
  ShopProfile: undefined;
  EditShopProfile: undefined;
  /** Account actions: switch shop, theme, sign out (from Home's icon and the Menu). */
  Profile: undefined;
  /** The chooser for Home's shortcuts. */
  EditShortcuts: undefined;

  // --- wave 2: sales ---
  History: undefined;
  /** History on Sales, to pick the bill a customer is returning from; `search` starts the search box (a customer's phone or name). */
  ReturnToCustomer: { search?: string } | undefined;
  /** History on Purchases, to pick the bill going back to the supplier. */
  ReturnToVendor: undefined;
  SaleDetail: { sale: SaleSummary };
  CustomerReturn: { sale: SaleSummary };
  VendorBill: { id: string; summary?: VendorBillSummary };
  VendorReturn: { bill: VendorBill; lots: LotDetail[] };
  ReturnDone: {
    kind: 'customer' | 'vendor';
    id: string;
    number: string | null;
    amount: number;
  };
  SellEstimates: undefined;
  EstimateDetail: { id: string };
  EstimateEdit: { id: string };
  Pricing: undefined;
  PriceEdit: { item: InventoryItem };

  // --- wave 4: reports and accounting (read-only) ---
  Analytics: undefined;
  /** One analytics report, opened from the hub with its period. */
  AnalyticsReport: { kind: AnalyticsKind; period: Period };
  VendorMoney: undefined;
  CustomerMoney: undefined;
  StockValue: undefined;
  Books: undefined;
  Journal: undefined;
  JournalEntry: { id: string };
  Ledger: undefined;
  /** `balance` is the server's balance text when the opener had it (trial balance row). */
  AccountLedger: { accountId: string; name: string; code: string; balance?: string };
  TrialBalance: undefined;
  GstReturns: undefined;
  // --- wave 5: staff (HR for owners) ---
  StaffHome: undefined;
  StaffToday: undefined;
  StaffRequests: undefined;
  /** From Today (a person and day), a person's page, or Requests. */
  StaffRecordLeave: { employeeId?: string; date?: string } | undefined;
  StaffPeople: undefined;
  StaffPerson: { id: string };
  /** No `id`: a new person. */
  StaffPersonForm: { id?: string } | undefined;
  StaffSalaries: undefined;
  StaffSalaryMonth: { runId: string };
  StaffSalaryLine: { runId: string; lineId: string };
  StaffAdvances: undefined;
  /** `employeeId`: the person already chosen (from a person's advances). */
  StaffGiveAdvance: { employeeId?: string } | undefined;
  StaffNotices: undefined;
  StaffNewNotice: undefined;
  StaffSettings: undefined;
  // --- end wave 5 ---
  // --- wave 7: cafe (`bill` is a key of `CafeBills`: `counter` or a table's) ---
  CafeOrder: { bill: string; table?: CafeTableRef; fromMenu?: boolean };
  CafeMenu: { bill: string; title: string };
  CafePay: { bill: string };
  CafeDone: { bill: string };
  CafeCustomer: { bill: string };
  CafeSoldOut: undefined;
  CafeThrowAway: undefined;
  CafeCount: undefined;
  CafeTables: undefined;
  // --- end wave 7 ---
  // --- parity: sales ---
  /** This user's other open bills, to take one up on Sell. */
  HeldBills: undefined;
  /** "Turn into a GST bill" when items of the estimate need a decision first. */
  EstimateBill: { id: string };
  /** Correct a purchase bill's charges, discount or round off. */
  VendorBillAmend: { bill: VendorBill };
  // --- end parity: sales ---
  // --- parity: search and products ---
  /** Edit a batch's details (name, company, barcode, location, HSN, the shop's own fields). */
  ProductEdit: { item: InventoryItem };
  // --- end parity: search and products ---
  // --- parity: setup ---
  /** The stock draft (an entry estimate loaded as a bill) checked and saved as a vendor bill. */
  EstimateToBill: undefined;
  /** A charge or a write-off on a credit account (a customer's or a vendor's). */
  CreditAdjust: { account: CreditAccount; kind: 'charge' | 'writeOff' };
  /** One member's role and access switches (owner only). */
  TeamMember: { userId: string };
  InvoiceSettings: undefined;
  MyAccount: undefined;
  PlanPayments: undefined;
  // --- end parity: setup ---
  // --- parity: reports ---
  CustomerRecord: { customerId: string; name: string; period: Period };
  ProductRecord: { productId: string; name: string; period: Period };
  ProfitLoss: undefined;
  BalanceSheet: undefined;
  ChartOfAccounts: undefined;
  /** `template`: a `JournalTemplateId` to start from; none opens the template picker. */
  JournalNew: { template?: string } | undefined;
  OpeningBalances: undefined;
  CustomerAccounts: undefined;
  VendorAccounts: undefined;
  PartyStatement: { type: 'CUSTOMER' | 'VENDOR'; partyRefId: string; name: string };
  /** One table of a GST return for a month (`YYYY-MM`), row by row. */
  GstLines: { ret: 'gstr1' | 'gstr2'; table: string; period: string };
  // --- end parity: reports ---
  // --- parity: staff ---
  // parity staff / attendance
  /** One person's month: a calendar with coloured days and the month's summary (`month` = `yyyy-MM`, default this month). */
  StaffPersonMonth: { employeeId: string; month?: string };
  /** The month register (`month` = `yyyy-MM`, default this month; `unmarked` opens on "Not marked"). */
  StaffRegister: { month?: string; unmarked?: boolean } | undefined;
  /** One person's day: the mark, the sessions, the note, punches and history. */
  StaffDay: { employeeId: string; date: string };
  /** Approve a waiting attendance request (`id`) with corrected times. */
  StaffAttendanceApprove: { id: string };
  /** Every attendance request, decided ones too. */
  StaffAttendanceRequests: undefined;
  /** Every leave request by status; one person's with `employeeId`. */
  StaffLeave: { employeeId?: string } | undefined;
  /** Leave left per person and leave type; one person's with `employeeId`. */
  StaffLeaveBalances: { employeeId?: string } | undefined;
  // end parity staff / attendance
  // parity staff / people
  /** One topic of a person each, opened from the rows of `StaffPerson`. */
  StaffPersonShift: { id: string };
  StaffPersonPay: { id: string };
  StaffPersonPayChange: { id: string };
  StaffPersonBank: { id: string };
  StaffPersonPf: { id: string };
  StaffPersonPhone: { id: string };
  StaffPersonLogin: { id: string };
  StaffPersonChanges: { id: string };
  StaffPersonPayslips: { id: string };
  StaffPersonAdvances: { id: string };
  /** Give a shift to several people at once (from People). */
  StaffShiftAssign: undefined;
  // end parity staff / people
  // parity staff / pay
  /** The month's register: the server's totals, a row per person, and its Excel / PDF files. */
  StaffSalaryRegister: { runId: string };
  /** Payslips of a finalised month by email: tick who gets theirs. */
  StaffEmailPayslips: { runId: string };
  /** Who still has days with nothing marked in the month (finalise needs none). */
  StaffSalaryUnmarked: { runId: string };
  /** One person's advances and their statement; an advance can be cancelled here. */
  StaffAdvanceStatement: { employeeId: string };
  /** A sent notice: its text, who has read it, Withdraw. */
  StaffNotice: { id: string };
  // end parity staff / pay
  // parity staff / settings
  StaffShopHours: undefined;
  StaffShifts: undefined;
  /** The guided shift form: no `id` adds a shift, an `id` changes that one. */
  StaffShiftForm: { id?: string } | undefined;
  StaffCapture: undefined;
  StaffAppPrivacy: undefined;
  StaffHolidays: undefined;
  /** Holidays typed or pasted as a list; `year` is the one a line without a year gets. */
  StaffHolidayPaste: { year: number };
  StaffLeaveTypes: undefined;
  /** One leave type: no `id` adds a type. */
  StaffLeaveType: { id?: string } | undefined;
  StaffPayRules: undefined;
  /** The salary month's rules (start day, reminder, review); a started month is `StaffSalaryMonth`. */
  StaffSalaryMonthRules: undefined;
  StaffSalarySplit: undefined;
  StaffStatutory: undefined;
  StaffPayslipOptions: undefined;
  StaffRoles: undefined;
  /** A role's HR permissions, or with `userId` one person's own (`name` is shown on the screen). */
  StaffRolePermissions: { role: 'ADMIN' | 'MANAGER' | 'CASHIER'; userId?: string; name?: string };
  // end parity staff / settings
  // --- end parity: staff ---
  // --- parity: cafe ---
  CafeTable: { tableId: string };
  CafeQrSettings: undefined;
  CafeCountReport: undefined;
  // parity: cafe, menu
  /** A dish of the menu: `dishId` to change one; else a new one, in `sectionId` or a new section. */
  CafeDish: { dishId?: string; sectionId?: string; newSection?: string };
  CafeExtras: undefined;
  CafeExtraGroup: { groupId?: string };
  CafeRecipes: undefined;
  /** `target` is the recipe slot: `menu:<dish>[@<portion>]` or `extra:<group>=<option>`. */
  CafeRecipe: { target: string };
  // --- end parity: cafe ---
};

/** wave 7: the table session an Order screen is for (from the table board). */
export interface CafeTableRef {
  tableId: string;
  tableName: string;
  groupId: string | null;
  purchaseId: string | null;
}

export type RootNavigation = NativeStackNavigationProp<RootParams>;
