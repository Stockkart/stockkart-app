/** Whether the signed-in user may write to the books (`canWriteBooks`), from the shop's access. */
import { useShopDataIfAny } from '../../../app/shopData';
import { canWriteBooks } from '../reportAccess';

export function useBooksWrite(): boolean {
  const shopData = useShopDataIfAny();
  return shopData?.state.status === 'ready' && canWriteBooks(shopData.state.data.access);
}
