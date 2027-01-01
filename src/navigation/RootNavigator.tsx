/**
 * The navigation tree. The session phase decides which screens exist (React Navigation's auth-flow
 * pattern): signed out → Sign in; shops loading / to pick / none → those screens; ready → the
 * bottom tabs with the screens pushed over them, inside the shop's bill. Headers are the app's own
 * (`Screen` + `TopBar`), so the native header is off everywhere.
 */
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BillProvider, useSession, useShop } from '../app/services';
import { ShopDataProvider } from '../app/shopData';
import { Icon, type IconName } from '../components';
import { NoShopScreen, ShopPickerScreen, StartingScreen } from '../features/auth/ShopPickerScreen';
import { SignInScreen } from '../features/auth/SignInScreen';
import { CustomerDetailScreen } from '../features/contacts/CustomerDetailScreen';
import { CustomerFormScreen } from '../features/contacts/CustomerFormScreen';
import { CustomersScreen } from '../features/contacts/CustomersScreen';
import { VendorDetailScreen } from '../features/contacts/VendorDetailScreen';
import { VendorFormScreen } from '../features/contacts/VendorFormScreen';
import { VendorsScreen } from '../features/contacts/VendorsScreen';
// --- wave 4: reports and accounting ---
import { AnalyticsReportScreen } from '../features/reports/AnalyticsReportScreen';
import { AnalyticsScreen } from '../features/reports/AnalyticsScreen';
import { BooksScreen } from '../features/reports/BooksScreen';
import { GstReturnsScreen } from '../features/reports/GstReturnsScreen';
import { JournalEntryScreen, JournalScreen } from '../features/reports/JournalScreens';
import { AccountLedgerScreen, LedgerScreen } from '../features/reports/LedgerScreens';
import { CustomerMoneyScreen, VendorMoneyScreen } from '../features/reports/MoneyReportScreen';
import { StockValueScreen } from '../features/reports/StockValueScreen';
import { TrialBalanceScreen } from '../features/reports/TrialBalanceScreen';
// --- parity: reports ---
import { ChartOfAccountsScreen } from '../features/reports/accounting/ChartOfAccountsScreen';
import {
  JournalNewScreen,
  OpeningBalancesScreen,
} from '../features/reports/accounting/JournalNewScreen';
import {
  CustomerAccountsScreen,
  PartyStatementScreen,
  VendorAccountsScreen,
} from '../features/reports/accounting/PartyScreens';
import {
  BalanceSheetScreen,
  ProfitLossScreen,
} from '../features/reports/accounting/StatementScreens';
import {
  CustomerRecordScreen,
  ProductRecordScreen,
} from '../features/reports/analytics/RecordScreens';
import { GstLinesScreen } from '../features/reports/GstLinesScreen';
// --- end parity: reports ---
// --- end wave 4 ---
import { CreditDetailScreen } from '../features/credit/CreditDetailScreen';
import { CreditScreen } from '../features/credit/CreditScreen';
import { RecordPaymentScreen } from '../features/credit/RecordPaymentScreen';
import { EditShortcutsScreen } from '../features/home/EditShortcutsScreen';
import { HomeScreen } from '../features/home/HomeScreen';
import { MoreScreen } from '../features/more/MoreScreen';
import { ProductDetailScreen } from '../features/products/ProductDetailScreen';
// parity: search and products
import { ProductEditScreen } from '../features/products/ProductEditScreen';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { LowStockScreen } from '../features/reminders/LowStockScreen';
import { ReminderDetailScreen } from '../features/reminders/ReminderDetailScreen';
import { ReminderFormScreen } from '../features/reminders/ReminderFormScreen';
import { RemindersScreen } from '../features/reminders/RemindersScreen';
import { CustomerScreen } from '../features/sell/CustomerScreen';
import { DoneScreen } from '../features/sell/DoneScreen';
import { PayScreen } from '../features/sell/PayScreen';
import { ScannerScreen } from '../features/sell/ScannerScreen';
import { SellScreen } from '../features/sell/SellScreen';
// --- wave 2: sales ---
import { CustomerReturnScreen } from '../features/sales/CustomerReturnScreen';
import { EstimateDetailScreen } from '../features/sales/EstimateDetailScreen';
import { EstimateEditScreen } from '../features/sales/EstimateEditScreen';
import {
  HistoryScreen,
  ReturnToCustomerScreen,
  ReturnToVendorScreen,
} from '../features/sales/HistoryScreen';
import { PriceEditScreen } from '../features/sales/PriceEditScreen';
import { PricingScreen } from '../features/sales/PricingScreen';
import { ReturnDoneScreen } from '../features/sales/ReturnDoneScreen';
import { SaleDetailScreen } from '../features/sales/SaleDetailScreen';
import { SellEstimatesScreen } from '../features/sales/SellEstimatesScreen';
import { VendorBillScreen } from '../features/sales/VendorBillScreen';
import { VendorReturnScreen } from '../features/sales/VendorReturnScreen';
// --- end wave 2 ---
import { BarcodesScreen } from '../features/stock/BarcodesScreen';
import { EntryEstimatesScreen } from '../features/stock/EntryEstimatesScreen';
import { RestockScreen } from '../features/stock/RestockScreen';
import { StockCorrectionsScreen } from '../features/stock/StockCorrectionsScreen';
import { StockDraftProvider } from '../features/stock/StockDraftContext';
import { StockEntryScreen } from '../features/stock/StockEntryScreen';
import { StockLineScreen } from '../features/stock/StockLineScreen';
import { VendorPickerScreen } from '../features/stock/VendorPickerScreen';
import { MyPlanScreen } from '../features/plan/MyPlanScreen';
import { PlanExpiredSheet } from '../features/plan/PlanExpiredSheet';
import { PlanFeaturesScreen } from '../features/plan/PlanFeaturesScreen';
import { EditShopProfileScreen } from '../features/profile/EditShopProfileScreen';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { ShopProfileScreen } from '../features/profile/ShopProfileScreen';
import { ReferralsScreen } from '../features/referrals/ReferralsScreen';
import { InviteScreen } from '../features/team/InviteScreen';
import { MyInvitationsScreen } from '../features/team/MyInvitationsScreen';
import { TeamScreen } from '../features/team/TeamScreen';
import { StaffAdvancesScreen, StaffGiveAdvanceScreen } from '../features/staff/StaffAdvancesScreen';
import { StaffHomeScreen } from '../features/staff/StaffHomeScreen';
import { StaffNewNoticeScreen, StaffNoticesScreen } from '../features/staff/StaffNoticesScreen';
import { StaffPeopleScreen } from '../features/staff/StaffPeopleScreen';
import { StaffPersonFormScreen } from '../features/staff/StaffPersonFormScreen';
import { StaffPersonScreen } from '../features/staff/StaffPersonScreen';
import { StaffRecordLeaveScreen } from '../features/staff/StaffRecordLeaveScreen';
import { StaffRequestsScreen } from '../features/staff/StaffRequestsScreen';
import { StaffSalariesScreen } from '../features/staff/StaffSalariesScreen';
import { StaffSalaryLineScreen } from '../features/staff/StaffSalaryLineScreen';
import { StaffSalaryMonthScreen } from '../features/staff/StaffSalaryMonthScreen';
import { StaffSettingsScreen } from '../features/staff/StaffSettingsScreen';
import { StaffTodayScreen } from '../features/staff/StaffTodayScreen';
// --- parity: staff ---
// parity staff / attendance
import { StaffAttendanceApproveScreen } from '../features/staff/attendance/StaffAttendanceApproveScreen';
import { StaffAttendanceRequestsScreen } from '../features/staff/attendance/StaffAttendanceRequestsScreen';
import { StaffDayScreen } from '../features/staff/attendance/StaffDayScreen';
import { StaffLeaveBalancesScreen } from '../features/staff/attendance/StaffLeaveBalancesScreen';
import { StaffLeaveScreen } from '../features/staff/attendance/StaffLeaveScreen';
import { StaffPersonMonthScreen } from '../features/staff/attendance/StaffPersonMonthScreen';
import { StaffRegisterScreen } from '../features/staff/attendance/StaffRegisterScreen';
// end parity staff / attendance
// parity staff / people
import { StaffPersonAdvancesScreen } from '../features/staff/people/StaffPersonAdvancesScreen';
import { StaffPersonBankScreen } from '../features/staff/people/StaffPersonBankScreen';
import { StaffPersonChangesScreen } from '../features/staff/people/StaffPersonChangesScreen';
import { StaffPersonLoginScreen } from '../features/staff/people/StaffPersonLoginScreen';
import { StaffPersonPayChangeScreen } from '../features/staff/people/StaffPersonPayChangeScreen';
import { StaffPersonPayScreen } from '../features/staff/people/StaffPersonPayScreen';
import { StaffPersonPayslipsScreen } from '../features/staff/people/StaffPersonPayslipsScreen';
import { StaffPersonPfScreen } from '../features/staff/people/StaffPersonPfScreen';
import { StaffPersonPhoneScreen } from '../features/staff/people/StaffPersonPhoneScreen';
import { StaffPersonShiftScreen } from '../features/staff/people/StaffPersonShiftScreen';
import { StaffShiftAssignScreen } from '../features/staff/people/StaffShiftAssignScreen';
// end parity staff / people
// parity staff / pay
import { StaffAdvanceStatementScreen } from '../features/staff/pay/StaffAdvanceStatementScreen';
import { StaffEmailPayslipsScreen } from '../features/staff/pay/StaffEmailPayslipsScreen';
import { StaffNoticeScreen } from '../features/staff/pay/StaffNoticeScreen';
import { StaffSalaryRegisterScreen } from '../features/staff/pay/StaffSalaryRegisterScreen';
import { StaffSalaryUnmarkedScreen } from '../features/staff/pay/StaffSalaryUnmarkedScreen';
// end parity staff / pay
// parity staff / settings
import {
  StaffAppPrivacyScreen,
  StaffCaptureScreen,
} from '../features/staff/settings/StaffCaptureScreens';
import {
  StaffHolidayPasteScreen,
  StaffHolidaysScreen,
} from '../features/staff/settings/StaffHolidaysScreens';
import {
  StaffLeaveTypeScreen,
  StaffLeaveTypesScreen,
} from '../features/staff/settings/StaffLeaveTypesScreens';
import {
  StaffPayRulesScreen,
  StaffSalaryMonthRulesScreen,
  StaffSalarySplitScreen,
  StaffStatutoryScreen,
} from '../features/staff/settings/StaffPayRulesScreens';
import { StaffPayslipOptionsScreen } from '../features/staff/settings/StaffPayslipOptionsScreen';
import {
  StaffRolePermissionsScreen,
  StaffRolesScreen,
} from '../features/staff/settings/StaffRolesScreens';
import {
  StaffShiftFormScreen,
  StaffShiftsScreen,
} from '../features/staff/settings/StaffShiftsScreens';
import { StaffShopHoursScreen } from '../features/staff/settings/StaffShopHoursScreen';
// end parity staff / settings
// --- end parity: staff ---
import {
  CafeCustomerScreen,
  CafeDoneScreen,
  CafeMenuScreen,
  CafePayScreen,
} from '../features/cafe/CafeBillScreens';
import { CafeCountScreen } from '../features/cafe/CafeCountScreen';
import { CafeOrderScreen } from '../features/cafe/CafeOrderScreen';
import { CafeSoldOutScreen } from '../features/cafe/CafeSoldOutScreen';
import { CafeTablesScreen } from '../features/cafe/CafeTablesScreen';
import { CafeThrowAwayScreen } from '../features/cafe/CafeThrowAwayScreen';
// --- parity: sales ---
import {
  EstimateBillScreen,
  HeldBillsScreen,
  VendorBillAmendScreen,
} from '../features/sales/parityScreens';
// --- end parity: sales ---
// --- parity: setup ---
import { CreditAdjustScreen } from '../features/credit/CreditAdjustScreen';
import { PlanPaymentsScreen } from '../features/plan/PlanPaymentsScreen';
import { InvoiceSettingsScreen } from '../features/profile/InvoiceSettingsScreen';
import { MyAccountScreen } from '../features/profile/MyAccountScreen';
import { EstimateToBillScreen } from '../features/stock/EstimateToBillScreen';
import { TeamMemberScreen } from '../features/team/TeamMemberScreen';
// --- end parity: setup ---
// --- parity: cafe ---
import { CafeCountReportScreen } from '../features/cafe/tablesQr/CafeCountReportScreen';
import { CafeQrSettingsScreen } from '../features/cafe/tablesQr/CafeQrSettingsScreen';
import { CafeTableScreen } from '../features/cafe/tablesQr/CafeTableScreen';
// parity: cafe, menu
import { DishFormScreen } from '../features/cafe/menuEdit/DishFormScreen';
import { ExtraGroupScreen } from '../features/cafe/menuEdit/ExtraGroupScreen';
import { ExtrasScreen } from '../features/cafe/menuEdit/ExtrasScreen';
import { RecipeEditScreen } from '../features/cafe/menuEdit/RecipeEditScreen';
import { RecipesScreen } from '../features/cafe/menuEdit/RecipesScreen';
// --- end parity: cafe ---
import { t, type StringId } from '../i18n';
import { fontFamily, useTheme } from '../theme';
import type { RootParams, TabParams } from './routes';

const Stack = createNativeStackNavigator<RootParams & { SignIn: undefined; Shops: undefined }>();
const Tabs = createBottomTabNavigator<TabParams>();

const TAB_ICON: Record<keyof TabParams, IconName> = {
  Home: 'home',
  Sell: 'sell',
  Products: 'products',
  Credit: 'credit',
  More: 'more',
};

const TAB_LABEL: Record<keyof TabParams, StringId> = {
  Home: 'tab.home',
  Sell: 'tab.sell',
  Products: 'tab.products',
  Credit: 'tab.credit',
  More: 'tab.more',
};

const TAB_ICON_SIZE = 24;
/** The navigator's own 10 sp label is the smallest text in the app; 12 sp reads. */
const TAB_LABEL_SIZE = 12;
const TAB_LABEL_LINE = 16;
/** Icon 24 + label 16 + padding; the bottom inset is added to it. */
const TAB_BAR_HEIGHT = 60;

function MainTabs() {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  // wave 7: a cafe's Sell tab reads "Orders".
  const cafe = useShop().verticalId === 'cafe';
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: tokens.color.brand,
        tabBarInactiveTintColor: tokens.color.textSecondary,
        tabBarStyle: {
          backgroundColor: tokens.color.bgElevated,
          borderTopColor: tokens.color.borderDefault,
          // Room for the larger label: the navigator's own height fits a 10 sp label only.
          height: TAB_BAR_HEIGHT + insets.bottom,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamily.medium,
          fontSize: TAB_LABEL_SIZE,
          lineHeight: TAB_LABEL_LINE,
        },
        // parity: search and products — a cafe's Products tab reads "Stock" (its screen is Ingredients).
        tabBarLabel: t(
          cafe && route.name === 'Sell'
            ? 'tab.orders'
            : cafe && route.name === 'Products'
            ? 'tab.ingredients'
            : TAB_LABEL[route.name],
        ),
        tabBarButtonTestID: `tab-${route.name}`,
        tabBarIcon: ({ focused }) => (
          <Icon
            name={TAB_ICON[route.name]}
            size={TAB_ICON_SIZE}
            color={focused ? 'brand' : 'textSecondary'}
          />
        ),
      })}
    >
      <Tabs.Screen name="Home" component={HomeScreen} />
      <Tabs.Screen name="Sell" component={SellScreen} />
      <Tabs.Screen name="Products" component={ProductsScreen} />
      <Tabs.Screen name="Credit" component={CreditScreen} />
      <Tabs.Screen name="More" component={MoreScreen} />
    </Tabs.Navigator>
  );
}

/** wave 6: the tabs plus the sheet that offers My Plan on the plan-expired 402. */
function MainWithPlanSheet() {
  return (
    <>
      <MainTabs />
      <PlanExpiredSheet />
    </>
  );
}

export function RootNavigator() {
  const state = useSession();
  const { tokens } = useTheme();
  const screenOptions = {
    headerShown: false,
    contentStyle: { backgroundColor: tokens.color.bgCanvas },
  } as const;

  if (state.phase === 'ready') {
    return (
      <ShopDataProvider shop={state.shop}>
        <BillProvider shop={state.shop}>
          <StockDraftProvider shopId={state.shop.shopId}>
            <Stack.Navigator screenOptions={screenOptions} key={state.shop.shopId}>
              <Stack.Screen name="Main" component={MainWithPlanSheet} />
              <Stack.Screen name="Scanner" component={ScannerScreen} />
              <Stack.Screen name="Customer" component={CustomerScreen} />
              <Stack.Screen name="Pay" component={PayScreen} />
              <Stack.Screen
                name="Done"
                component={DoneScreen}
                options={{ gestureEnabled: false }}
              />
              <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
              <Stack.Screen name="CreditDetail" component={CreditDetailScreen} />
              <Stack.Screen name="RecordPayment" component={RecordPaymentScreen} />
              {/* wave 3: contacts and reminders */}
              <Stack.Screen name="Customers" component={CustomersScreen} />
              <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} />
              <Stack.Screen name="CustomerForm" component={CustomerFormScreen} />
              <Stack.Screen name="Vendors" component={VendorsScreen} />
              <Stack.Screen name="VendorDetail" component={VendorDetailScreen} />
              <Stack.Screen name="VendorForm" component={VendorFormScreen} />
              <Stack.Screen name="Reminders" component={RemindersScreen} />
              <Stack.Screen name="ReminderDetail" component={ReminderDetailScreen} />
              <Stack.Screen name="ReminderForm" component={ReminderFormScreen} />
              <Stack.Screen name="LowStock" component={LowStockScreen} />
              {/* end wave 3 */}
              <Stack.Screen name="StockEntry" component={StockEntryScreen} />
              <Stack.Screen name="StockLine" component={StockLineScreen} />
              <Stack.Screen name="VendorPicker" component={VendorPickerScreen} />
              <Stack.Screen name="EntryEstimates" component={EntryEstimatesScreen} />
              <Stack.Screen name="StockCorrections" component={StockCorrectionsScreen} />
              <Stack.Screen name="Barcodes" component={BarcodesScreen} />
              <Stack.Screen name="Restock" component={RestockScreen} />
              {/* wave 6: team, plan and profile */}
              <Stack.Screen name="Team" component={TeamScreen} />
              <Stack.Screen name="Invite" component={InviteScreen} />
              <Stack.Screen name="MyInvitations" component={MyInvitationsScreen} />
              <Stack.Screen name="MyPlan" component={MyPlanScreen} />
              <Stack.Screen name="PlanFeatures" component={PlanFeaturesScreen} />
              <Stack.Screen name="Referrals" component={ReferralsScreen} />
              <Stack.Screen name="ShopProfile" component={ShopProfileScreen} />
              <Stack.Screen name="EditShopProfile" component={EditShopProfileScreen} />
              <Stack.Screen name="Profile" component={ProfileScreen} />
              <Stack.Screen name="EditShortcuts" component={EditShortcutsScreen} />
              {/* --- wave 2: sales --- */}
              <Stack.Screen name="History" component={HistoryScreen} />
              <Stack.Screen name="ReturnToCustomer" component={ReturnToCustomerScreen} />
              <Stack.Screen name="ReturnToVendor" component={ReturnToVendorScreen} />
              <Stack.Screen name="SaleDetail" component={SaleDetailScreen} />
              <Stack.Screen name="CustomerReturn" component={CustomerReturnScreen} />
              <Stack.Screen name="VendorBill" component={VendorBillScreen} />
              <Stack.Screen name="VendorReturn" component={VendorReturnScreen} />
              <Stack.Screen name="ReturnDone" component={ReturnDoneScreen} />
              <Stack.Screen name="SellEstimates" component={SellEstimatesScreen} />
              <Stack.Screen name="EstimateDetail" component={EstimateDetailScreen} />
              <Stack.Screen name="EstimateEdit" component={EstimateEditScreen} />
              <Stack.Screen name="Pricing" component={PricingScreen} />
              <Stack.Screen name="PriceEdit" component={PriceEditScreen} />
              {/* --- wave 4: reports and accounting --- */}
              <Stack.Screen name="Analytics" component={AnalyticsScreen} />
              <Stack.Screen name="AnalyticsReport" component={AnalyticsReportScreen} />
              <Stack.Screen name="VendorMoney" component={VendorMoneyScreen} />
              <Stack.Screen name="CustomerMoney" component={CustomerMoneyScreen} />
              <Stack.Screen name="StockValue" component={StockValueScreen} />
              <Stack.Screen name="Books" component={BooksScreen} />
              <Stack.Screen name="Journal" component={JournalScreen} />
              <Stack.Screen name="JournalEntry" component={JournalEntryScreen} />
              <Stack.Screen name="Ledger" component={LedgerScreen} />
              <Stack.Screen name="AccountLedger" component={AccountLedgerScreen} />
              <Stack.Screen name="TrialBalance" component={TrialBalanceScreen} />
              <Stack.Screen name="GstReturns" component={GstReturnsScreen} />
              {/* --- end wave 4 --- */}
              {/* wave 5: staff */}
              <Stack.Screen name="StaffHome" component={StaffHomeScreen} />
              <Stack.Screen name="StaffToday" component={StaffTodayScreen} />
              <Stack.Screen name="StaffRequests" component={StaffRequestsScreen} />
              <Stack.Screen name="StaffRecordLeave" component={StaffRecordLeaveScreen} />
              <Stack.Screen name="StaffPeople" component={StaffPeopleScreen} />
              <Stack.Screen name="StaffPerson" component={StaffPersonScreen} />
              <Stack.Screen name="StaffPersonForm" component={StaffPersonFormScreen} />
              <Stack.Screen name="StaffSalaries" component={StaffSalariesScreen} />
              <Stack.Screen name="StaffSalaryMonth" component={StaffSalaryMonthScreen} />
              <Stack.Screen name="StaffSalaryLine" component={StaffSalaryLineScreen} />
              <Stack.Screen name="StaffAdvances" component={StaffAdvancesScreen} />
              <Stack.Screen name="StaffGiveAdvance" component={StaffGiveAdvanceScreen} />
              <Stack.Screen name="StaffNotices" component={StaffNoticesScreen} />
              <Stack.Screen name="StaffNewNotice" component={StaffNewNoticeScreen} />
              <Stack.Screen name="StaffSettings" component={StaffSettingsScreen} />
              {/* --- wave 7: cafe --- */}
              <Stack.Screen name="CafeOrder" component={CafeOrderScreen} />
              <Stack.Screen name="CafeMenu" component={CafeMenuScreen} />
              <Stack.Screen name="CafePay" component={CafePayScreen} />
              <Stack.Screen
                name="CafeDone"
                component={CafeDoneScreen}
                options={{ gestureEnabled: false }}
              />
              <Stack.Screen name="CafeCustomer" component={CafeCustomerScreen} />
              <Stack.Screen name="CafeSoldOut" component={CafeSoldOutScreen} />
              <Stack.Screen name="CafeTables" component={CafeTablesScreen} />
              <Stack.Screen name="CafeCount" component={CafeCountScreen} />
              <Stack.Screen name="CafeThrowAway" component={CafeThrowAwayScreen} />
              {/* --- parity: cafe --- */}
              <Stack.Screen name="CafeTable" component={CafeTableScreen} />
              <Stack.Screen name="CafeQrSettings" component={CafeQrSettingsScreen} />
              <Stack.Screen name="CafeCountReport" component={CafeCountReportScreen} />
              {/* parity: cafe, menu */}
              <Stack.Screen name="CafeDish" component={DishFormScreen} />
              <Stack.Screen name="CafeExtras" component={ExtrasScreen} />
              <Stack.Screen name="CafeExtraGroup" component={ExtraGroupScreen} />
              <Stack.Screen name="CafeRecipes" component={RecipesScreen} />
              <Stack.Screen name="CafeRecipe" component={RecipeEditScreen} />
              {/* --- end parity: cafe --- */}
              {/* --- end wave 7 --- */}
              {/* --- parity: sales --- */}
              <Stack.Screen name="HeldBills" component={HeldBillsScreen} />
              <Stack.Screen name="EstimateBill" component={EstimateBillScreen} />
              <Stack.Screen name="VendorBillAmend" component={VendorBillAmendScreen} />
              {/* --- end parity: sales --- */}
              {/* --- parity: search and products --- */}
              <Stack.Screen name="ProductEdit" component={ProductEditScreen} />
              {/* --- end parity: search and products --- */}
              {/* --- parity: setup --- */}
              <Stack.Screen name="EstimateToBill" component={EstimateToBillScreen} />
              <Stack.Screen name="CreditAdjust" component={CreditAdjustScreen} />
              <Stack.Screen name="TeamMember" component={TeamMemberScreen} />
              <Stack.Screen name="InvoiceSettings" component={InvoiceSettingsScreen} />
              <Stack.Screen name="MyAccount" component={MyAccountScreen} />
              <Stack.Screen name="PlanPayments" component={PlanPaymentsScreen} />
              {/* --- end parity: setup --- */}
              {/* --- parity: reports --- */}
              <Stack.Screen name="CustomerRecord" component={CustomerRecordScreen} />
              <Stack.Screen name="ProductRecord" component={ProductRecordScreen} />
              <Stack.Screen name="ProfitLoss" component={ProfitLossScreen} />
              <Stack.Screen name="BalanceSheet" component={BalanceSheetScreen} />
              <Stack.Screen name="ChartOfAccounts" component={ChartOfAccountsScreen} />
              <Stack.Screen name="JournalNew" component={JournalNewScreen} />
              <Stack.Screen name="OpeningBalances" component={OpeningBalancesScreen} />
              <Stack.Screen name="CustomerAccounts" component={CustomerAccountsScreen} />
              <Stack.Screen name="VendorAccounts" component={VendorAccountsScreen} />
              <Stack.Screen name="PartyStatement" component={PartyStatementScreen} />
              <Stack.Screen name="GstLines" component={GstLinesScreen} />
              {/* --- end parity: reports --- */}
              {/* --- parity: staff --- */}
              {/* parity staff / attendance */}
              <Stack.Screen name="StaffPersonMonth" component={StaffPersonMonthScreen} />
              <Stack.Screen name="StaffRegister" component={StaffRegisterScreen} />
              <Stack.Screen name="StaffDay" component={StaffDayScreen} />
              <Stack.Screen
                name="StaffAttendanceApprove"
                component={StaffAttendanceApproveScreen}
              />
              <Stack.Screen
                name="StaffAttendanceRequests"
                component={StaffAttendanceRequestsScreen}
              />
              <Stack.Screen name="StaffLeave" component={StaffLeaveScreen} />
              <Stack.Screen name="StaffLeaveBalances" component={StaffLeaveBalancesScreen} />
              {/* end parity staff / attendance */}
              {/* parity staff / people */}
              <Stack.Screen name="StaffPersonShift" component={StaffPersonShiftScreen} />
              <Stack.Screen name="StaffPersonPay" component={StaffPersonPayScreen} />
              <Stack.Screen name="StaffPersonPayChange" component={StaffPersonPayChangeScreen} />
              <Stack.Screen name="StaffPersonBank" component={StaffPersonBankScreen} />
              <Stack.Screen name="StaffPersonPf" component={StaffPersonPfScreen} />
              <Stack.Screen name="StaffPersonPhone" component={StaffPersonPhoneScreen} />
              <Stack.Screen name="StaffPersonLogin" component={StaffPersonLoginScreen} />
              <Stack.Screen name="StaffPersonChanges" component={StaffPersonChangesScreen} />
              <Stack.Screen name="StaffPersonPayslips" component={StaffPersonPayslipsScreen} />
              <Stack.Screen name="StaffPersonAdvances" component={StaffPersonAdvancesScreen} />
              <Stack.Screen name="StaffShiftAssign" component={StaffShiftAssignScreen} />
              {/* end parity staff / people */}
              {/* parity staff / pay */}
              <Stack.Screen name="StaffSalaryRegister" component={StaffSalaryRegisterScreen} />
              <Stack.Screen name="StaffEmailPayslips" component={StaffEmailPayslipsScreen} />
              <Stack.Screen name="StaffSalaryUnmarked" component={StaffSalaryUnmarkedScreen} />
              <Stack.Screen name="StaffAdvanceStatement" component={StaffAdvanceStatementScreen} />
              <Stack.Screen name="StaffNotice" component={StaffNoticeScreen} />
              {/* end parity staff / pay */}
              {/* parity staff / settings */}
              <Stack.Screen name="StaffShopHours" component={StaffShopHoursScreen} />
              <Stack.Screen name="StaffShifts" component={StaffShiftsScreen} />
              <Stack.Screen name="StaffShiftForm" component={StaffShiftFormScreen} />
              <Stack.Screen name="StaffCapture" component={StaffCaptureScreen} />
              <Stack.Screen name="StaffAppPrivacy" component={StaffAppPrivacyScreen} />
              <Stack.Screen name="StaffHolidays" component={StaffHolidaysScreen} />
              <Stack.Screen name="StaffHolidayPaste" component={StaffHolidayPasteScreen} />
              <Stack.Screen name="StaffLeaveTypes" component={StaffLeaveTypesScreen} />
              <Stack.Screen name="StaffLeaveType" component={StaffLeaveTypeScreen} />
              <Stack.Screen name="StaffPayRules" component={StaffPayRulesScreen} />
              <Stack.Screen name="StaffSalaryMonthRules" component={StaffSalaryMonthRulesScreen} />
              <Stack.Screen name="StaffSalarySplit" component={StaffSalarySplitScreen} />
              <Stack.Screen name="StaffStatutory" component={StaffStatutoryScreen} />
              <Stack.Screen name="StaffPayslipOptions" component={StaffPayslipOptionsScreen} />
              <Stack.Screen name="StaffRoles" component={StaffRolesScreen} />
              <Stack.Screen name="StaffRolePermissions" component={StaffRolePermissionsScreen} />
              {/* end parity staff / settings */}
              {/* --- end parity: staff --- */}
            </Stack.Navigator>
          </StockDraftProvider>
        </BillProvider>
      </ShopDataProvider>
    );
  }

  return (
    <Stack.Navigator screenOptions={screenOptions}>
      {state.phase === 'starting' ? (
        <Stack.Screen name="Shops" component={StartingScreen} />
      ) : state.phase === 'signedOut' ? (
        <Stack.Screen name="SignIn" component={SignInScreen} />
      ) : state.phase === 'noShop' ? (
        <Stack.Screen name="Shops" component={NoShopScreen} />
      ) : (
        <Stack.Screen name="Shops" component={ShopPickerScreen} />
      )}
    </Stack.Navigator>
  );
}
