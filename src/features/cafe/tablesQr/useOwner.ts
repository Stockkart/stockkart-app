/**
 * Whether the signed-in user is the shop's owner, the way the server asks it
 * (`ShopPermissions.hasOwnerAccess`, answered by `/shops/me/access`): null while the access is
 * loading. The owner-only cafe calls (a new QR code, deleting a table, saving the QR settings) are
 * never offered to anyone else, so they are never refused.
 */
import { useShopData } from '../../../app/shopData';

export function useOwner(): boolean | null {
  const { state } = useShopData();
  if (state.status === 'loading') return null;
  return state.status === 'ready' && state.data.access.owner === true;
}
