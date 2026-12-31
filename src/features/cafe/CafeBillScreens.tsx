/**
 * The bill screens a cafe table's order goes through, each the app's own screen under that table's
 * bill (`BillScope`): the menu to add from, Pay (Cash / UPI / Credit, the existing Pay screen),
 * Done (share the invoice) and the customer picker. The counter bill uses the plain routes.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { BillScope } from '../../app/services';
import { Notice, Screen } from '../../components';
import { t } from '../../i18n';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { CustomerScreen } from '../sell/CustomerScreen';
import { DoneScreen } from '../sell/DoneScreen';
import { PayScreen } from '../sell/PayScreen';
import { useCafeBillController } from './CafeBills';
import { MenuBody } from './MenuBody';

function Gone() {
  const navigation = useNavigation<RootNavigation>();
  return (
    <Screen title={t('cafe.orderTitle')} onBack={() => navigation.goBack()} testID="cafe-gone">
      <Notice tone="info" title={t('cafe.orderGone')} />
    </Screen>
  );
}

export function CafeMenuScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafeMenu'>>();
  const navigation = useNavigation<RootNavigation>();
  const controller = useCafeBillController(route.params.bill);
  if (!controller) return <Gone />;
  return (
    <BillScope controller={controller}>
      <Screen
        title={route.params.title}
        onBack={() => navigation.goBack()}
        backTestID="cafe-menu-back"
        testID="cafe-menu-screen"
      >
        <MenuBody onViewOrder={() => navigation.goBack()} />
      </Screen>
    </BillScope>
  );
}

export function CafePayScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafePay'>>();
  const navigation = useNavigation<RootNavigation>();
  const key = route.params.bill;
  const controller = useCafeBillController(key);
  if (!controller) return <Gone />;
  return (
    <BillScope controller={controller}>
      <PayScreen
        onPaid={() => navigation.replace('CafeDone', { bill: key })}
        onCustomer={() => navigation.navigate('CafeCustomer', { bill: key })}
      />
    </BillScope>
  );
}

export function CafeDoneScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafeDone'>>();
  const controller = useCafeBillController(route.params.bill);
  if (!controller) return <Gone />;
  return (
    <BillScope controller={controller}>
      <DoneScreen />
    </BillScope>
  );
}

export function CafeCustomerScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafeCustomer'>>();
  const controller = useCafeBillController(route.params.bill);
  if (!controller) return <Gone />;
  return (
    <BillScope controller={controller}>
      <CustomerScreen />
    </BillScope>
  );
}
