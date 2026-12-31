/**
 * Wave 7: renders a cafe table's Pay screen the way the Order screen reaches it (a table bill made
 * in `CafeBills`, its key in the route), for screen tests.
 */
import { useMemo } from 'react';

import { CafePayScreen } from '../src/features/cafe/CafeBillScreens';
import { useCafeBills } from '../src/features/cafe/CafeBills';
import { route } from './navigation';

export function CafeBillScreensForTest({
  tableId,
  purchaseId,
}: {
  tableId: string;
  purchaseId: string;
}) {
  const bills = useCafeBills();
  const key = useMemo(() => bills.table(tableId, purchaseId), [bills, tableId, purchaseId]);
  route.params = { bill: key };
  return <CafePayScreen />;
}
