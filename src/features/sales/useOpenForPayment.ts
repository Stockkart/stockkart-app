/**
 * Puts a bill on the Sell tab and lands on Payment (with Sell under it, so Back shows the bill).
 * The bill that was on Sell stays open on the server as a held bill; an empty one is discarded.
 */
import { useNavigation } from '@react-navigation/native';

import { useBill } from '../../app/services';
import type { RootNavigation } from '../../navigation/routes';

export function useOpenForPayment(): (purchaseId: string) => Promise<void> {
  const navigation = useNavigation<RootNavigation>();
  const { bill } = useBill();
  return async (purchaseId) => {
    const current = bill.state().bill;
    if (current && (current.items ?? []).length === 0) {
      await bill.discard().catch(() => undefined);
    }
    await bill.open(purchaseId);
    navigation.popTo('Main', { screen: 'Sell' });
    navigation.navigate('Pay');
  };
}
