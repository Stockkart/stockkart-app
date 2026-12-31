/**
 * How credit balances read on the phone, the same rules as the web's `presentCreditBalance`
 * (`core/credit/src/model/credit-utils.ts`): for a customer, a balance above zero "owes you", below
 * zero "paid ahead", zero is settled. The list shows customers only (vendors are paid from More →
 * Vendors, `contacts/contactsView.ts`), those who owe first and the biggest amount first. Pure.
 */
import type { CreditAccount, CreditEntry } from '../../api/contracts';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { shortDate } from '../products/productView';

/** Amounts closer to zero than this are settled (the web's `BALANCE_EPS`). */
export const BALANCE_EPS = 0.005;

export type BalanceTone = 'owes' | 'ahead' | 'settled';

export interface BalanceView {
  tone: BalanceTone;
  headline: string;
  amount: string;
}

export function balanceView(balance: number): BalanceView {
  if (Math.abs(balance) < BALANCE_EPS) {
    return { tone: 'settled', headline: t('credit.settled'), amount: rupees(0) };
  }
  if (balance > 0) {
    return { tone: 'owes', headline: t('credit.owesYou'), amount: rupees(balance) };
  }
  return { tone: 'ahead', headline: t('credit.paidAhead'), amount: rupees(-balance) };
}

/** Customers who owe (largest first), then those who paid ahead, then settled (by name). */
export function customerAccounts(accounts: readonly CreditAccount[]): CreditAccount[] {
  const rank = (a: CreditAccount) =>
    a.currentBalance >= BALANCE_EPS ? 0 : a.currentBalance <= -BALANCE_EPS ? 1 : 2;
  return accounts
    .filter((a) => a.partyType === 'CUSTOMER')
    .slice()
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      const byAmount = Math.abs(b.currentBalance) - Math.abs(a.currentBalance);
      if (byAmount !== 0) return byAmount;
      return a.partyDisplayName.localeCompare(b.partyDisplayName);
    });
}

/** The total customers owe the shop (positive balances only). */
export function totalOwed(accounts: readonly CreditAccount[]): number {
  return accounts
    .filter((a) => a.partyType === 'CUSTOMER' && a.currentBalance >= BALANCE_EPS)
    .reduce((sum, a) => sum + a.currentBalance, 0);
}

/**
 * A credit entry as one row: what happened and when, and the amount. `DECREASE_DUE` (a payment, a
 * return, a write-off) lowers what the customer owes; `INCREASE_DUE` (a credit bill) raises it.
 */
export function entryView(entry: CreditEntry): {
  title: string;
  line: string;
  amount: string;
  tone: 'owes' | 'paid';
} {
  const paid = entry.direction === 'DECREASE_DUE';
  const when = shortDate(entry.createdAt);
  const method = entry.paymentMethod ? methodLabel(entry.paymentMethod) : null;
  return {
    title: entryTitle(entry.entryType, paid),
    line: [when, method, entry.note].filter(Boolean).join(' · '),
    amount: rupees(entry.amount),
    tone: paid ? 'paid' : 'owes',
  };
}

export function methodLabel(method: string): string {
  switch (method) {
    case 'CASH':
      return t('method.cash');
    case 'UPI':
    case 'ONLINE':
      return t('method.upi');
    case 'BANK':
      return t('method.bank');
    case 'CARD':
      return t('method.card');
    case 'ADJUSTMENT':
      return t('method.adjustment');
    default:
      return method;
  }
}

function entryTitle(type: string, paid: boolean): string {
  switch (type) {
    case 'CHARGE':
      return t('credit.entryCharged');
    case 'SETTLEMENT':
      return t('credit.entryPaid');
    case 'RETURN':
      return t('credit.entryReturn');
    case 'ADJUSTMENT':
      return t('credit.entryAdjustment');
    default:
      return paid ? t('credit.entryPaid') : t('credit.entryCharged');
  }
}
