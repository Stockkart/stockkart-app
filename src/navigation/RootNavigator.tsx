/**
 * The navigation tree. The session phase decides which screens exist (React Navigation's auth-flow
 * pattern): signed out → Sign in; shops loading / to pick / none → those screens; ready → the
 * bottom tabs with the screens pushed over them, inside the shop's bill. Headers are the app's own
 * (`Screen` + `TopBar`), so the native header is off everywhere.
 */
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { BillProvider, useSession, useShop } from '../app/services';
import { ShopDataProvider } from '../app/shopData';
import { Icon, type IconName } from '../components';
import { NoShopScreen, ShopPickerScreen, StartingScreen } from '../features/auth/ShopPickerScreen';
import { SignInScreen } from '../features/auth/SignInScreen';
import { CreditDetailScreen } from '../features/credit/CreditDetailScreen';
import { CreditScreen } from '../features/credit/CreditScreen';
import { RecordPaymentScreen } from '../features/credit/RecordPaymentScreen';
import { HomeScreen } from '../features/home/HomeScreen';
import { MoreScreen } from '../features/more/MoreScreen';
import { ProductDetailScreen } from '../features/products/ProductDetailScreen';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { CustomerScreen } from '../features/sell/CustomerScreen';
import { DoneScreen } from '../features/sell/DoneScreen';
import { PayScreen } from '../features/sell/PayScreen';
import { ScannerScreen } from '../features/sell/ScannerScreen';
import { SellScreen } from '../features/sell/SellScreen';
import { BarcodesScreen } from '../features/stock/BarcodesScreen';
import { EntryEstimatesScreen } from '../features/stock/EntryEstimatesScreen';
import { RestockScreen } from '../features/stock/RestockScreen';
import { StockCorrectionsScreen } from '../features/stock/StockCorrectionsScreen';
import { StockDraftProvider } from '../features/stock/StockDraftContext';
import { StockEntryScreen } from '../features/stock/StockEntryScreen';
import { StockLineScreen } from '../features/stock/StockLineScreen';
import { VendorPickerScreen } from '../features/stock/VendorPickerScreen';
// --- wave 7: cafe ---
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
// --- end wave 7 ---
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

function MainTabs() {
  const { tokens } = useTheme();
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
        },
        tabBarLabelStyle: { fontFamily: fontFamily.medium },
        tabBarLabel: t(cafe && route.name === 'Sell' ? 'tab.orders' : TAB_LABEL[route.name]),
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
              <Stack.Screen name="Main" component={MainTabs} />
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
              <Stack.Screen name="StockEntry" component={StockEntryScreen} />
              <Stack.Screen name="StockLine" component={StockLineScreen} />
              <Stack.Screen name="VendorPicker" component={VendorPickerScreen} />
              <Stack.Screen name="EntryEstimates" component={EntryEstimatesScreen} />
              <Stack.Screen name="StockCorrections" component={StockCorrectionsScreen} />
              <Stack.Screen name="Barcodes" component={BarcodesScreen} />
              <Stack.Screen name="Restock" component={RestockScreen} />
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
              {/* --- end wave 7 --- */}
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
