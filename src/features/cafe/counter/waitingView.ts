/**
 * The words of the counter's "Paid, waiting for food" strip (web `ui/CounterWaitingStrip.tsx`
 * `waitingName`, `waitingLine`). The amount is the server's.
 */
import type { CafeCounterWaiting } from '../../../api/cafeOrderContracts';
import { t, tn, type StringId } from '../../../i18n';
import { timeText } from '../../../lib/dateText';
import { rupeesShort } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';

const MODE: Record<string, StringId> = {
  CASH: 'cafeCounter.cash',
  ONLINE: 'cafeCounter.online',
  CREDIT: 'cafeCounter.credit',
};

/** "Token 14", else the customer's name, else "Paid bill". */
export function waitingName(bill: Pick<CafeCounterWaiting, 'tokenNo' | 'customerName'>): string {
  const token = bill.tokenNo?.trim();
  if (token) return t('cafeCounter.token', { number: token });
  return bill.customerName?.trim() || t('cafeCounter.paidBill');
}

/** "₹45 · Cash · 11:05 am · 3 items"; a payment that is neither cash, online nor credit is a split. */
export function waitingLine(
  bill: Pick<CafeCounterWaiting, 'grandTotal' | 'paymentMethod' | 'paidAt' | 'itemCount'>,
): string {
  const mode = bill.paymentMethod ? MODE[bill.paymentMethod] ?? 'cafeCounter.split' : null;
  return dotJoin(
    rupeesShort(bill.grandTotal),
    mode ? t(mode) : null,
    timeText(bill.paidAt),
    tn('cafeCounter.items', bill.itemCount),
  );
}
