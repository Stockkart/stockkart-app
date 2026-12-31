/**
 * Past plan payments and the add-ons the shop has, from `GET /plans/shop/transactions` and
 * `GET /plans/shop/addons` (the web's Plan payment page lists both). Pure: the amounts are the
 * server's.
 */
import type { PlanPayment, ShopAddOn } from '../../api/setupContracts';
import { t, tn } from '../../i18n';
import { instantLabel } from '../../lib/instant';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';

export interface PaymentRow {
  id: string;
  title: string;
  line: string;
  amount: string;
  /** Refunded payments are drawn quietly. */
  refunded: boolean;
  /** The order whose receipt PDF can be shared, when the server has one. */
  receiptOrderId: string | null;
  receiptName: string;
}

function methodWord(method: string | null | undefined): string | null {
  switch ((method ?? '').toUpperCase()) {
    case '':
      return null;
    case 'WALLET':
      return t('planPayments.methodWallet');
    case 'FREE':
    case 'GRANT':
      return t('planPayments.methodFree');
    default:
      return t('planPayments.methodOnline');
  }
}

/** What was bought: the item names ("Starter, 2 × Extra user"), else the plan's name. */
export function paymentTitle(payment: PlanPayment): string {
  const items = (payment.items ?? [])
    .map((item) => {
      const name = item.name?.trim() || item.code?.trim() || '';
      if (!name) return '';
      return (item.quantity ?? 1) > 1 ? `${item.quantity} × ${name}` : name;
    })
    .filter(Boolean);
  if (items.length > 0) return items.join(', ');
  return payment.planName?.trim() || t('planPayments.payment');
}

export function paymentRows(payments: readonly PlanPayment[]): PaymentRow[] {
  return payments.map((p) => {
    const refunded = Boolean(p.refundedAt) || (p.status ?? '').toUpperCase() === 'REFUNDED';
    const total = p.totalAmount ?? p.amount ?? 0;
    const receipt = p.receiptAvailable && p.paymentOrderId ? p.paymentOrderId : null;
    return {
      id: p.id,
      title: paymentTitle(p),
      line: dotJoin(
        nb(instantLabel(p.createdAt)),
        methodWord(p.paymentMethod),
        p.termEndsAt ? nb(t('planPayments.until', { day: instantLabel(p.termEndsAt) })) : null,
        refunded ? t('planPayments.refunded') : null,
        receipt ? t('planPayments.receipt') : null,
      ),
      amount: rupees(total),
      refunded,
      receiptOrderId: receipt,
      receiptName: `StockKart-receipt-${(p.receiptNumber ?? p.id).replace(
        /[^A-Za-z0-9_-]+/g,
        '-',
      )}.pdf`,
    };
  });
}

export interface AddOnRow {
  id: string;
  title: string;
  line: string;
  live: boolean;
}

export function addOnRows(addOns: readonly ShopAddOn[]): AddOnRow[] {
  return addOns.map((a) => ({
    id: a.id,
    title:
      (a.quantity ?? 1) > 1
        ? `${a.quantity} × ${a.name?.trim() || a.addOnCode || ''}`
        : a.name?.trim() || a.addOnCode || t('planPayments.addOn'),
    line: dotJoin(
      a.live === false ? t('planPayments.addOnEnded') : t('planPayments.addOnLive'),
      typeof a.remainingCredits === 'number'
        ? nb(tn('planPayments.creditsLeft', a.remainingCredits))
        : null,
      a.expiresAt ? nb(t('planPayments.until', { day: instantLabel(a.expiresAt) })) : null,
    ),
    live: a.live !== false,
  }));
}
