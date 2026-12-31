/**
 * Hand entries on a credit account beyond a payment (the web's Credit page): a charge that adds
 * to what is owed (`POST /credit/charge`) and a write-off (`POST /credit/settlement` with
 * `ADJUSTMENT`: the balance goes down and no money moved); and the two extras of a payment the
 * first phone version left on the computer, a back-date and a bank reference. Pure.
 *
 * The server lets any member with the credit plan do these. The phone offers charges and
 * write-offs to the owner, admins and managers only: they change what people owe without a bill
 * or a payment behind them.
 */
import type { CreditAccount } from '../../api/contracts';
import type {
  CreditChargeRequest,
  CreditEntryKind,
  DetailedSettlementRequest,
} from '../../api/setupContracts';
import { t } from '../../i18n';
import { parseAmount } from '../../lib/money';

export type AdjustKind = Exclude<CreditEntryKind, 'payment'>;

/** Who the phone lets add a charge or write an amount off. */
export function canAdjustCredit(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN' || role === 'MANAGER';
}

/** A bank reference is only asked for where there is one: UPI, bank transfer, card. */
export function methodTakesReference(method: string): boolean {
  return method === 'UPI' || method === 'BANK' || method === 'CARD';
}

/** `yyyy-MM-dd` today or earlier, at most a year back. */
export function entryDayOk(day: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day <= today;
}

export interface AdjustForm {
  amount: string;
  /** `yyyy-MM-dd`. */
  day: string;
  note: string;
}

export interface AdjustErrors {
  amount?: string;
  note?: string;
}

/** A write-off needs a reason: it is the only record of why the money was let go. */
export function adjustErrors(kind: AdjustKind, form: AdjustForm, balance: number): AdjustErrors {
  const errors: AdjustErrors = {};
  const amount = parseAmount(form.amount);
  if (amount === null) errors.amount = t('payment.amountInvalid');
  else if (kind === 'writeOff' && amount - Math.max(0, balance) > 0.005)
    errors.amount = t('adjust.tooMuch');
  if (kind === 'writeOff' && form.note.trim() === '') errors.note = t('adjust.reasonNeeded');
  return errors;
}

function party(account: CreditAccount) {
  return {
    partyType: account.partyType,
    partyId: account.partyId,
    partyDisplayName: account.partyDisplayName,
    ...(account.partyPhone ? { partyPhone: account.partyPhone } : {}),
  };
}

/** The charge to send. `today` is left out so the server stamps its own day. */
export function chargeRequest(
  account: CreditAccount,
  form: AdjustForm,
  today: string,
  sourceKey: string,
): CreditChargeRequest {
  return {
    ...party(account),
    amount: parseAmount(form.amount) ?? 0,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    ...(form.day !== today ? { txnDate: form.day } : {}),
    sourceKey,
  };
}

/** The write-off to send. */
export function writeOffRequest(
  account: CreditAccount,
  form: AdjustForm,
  today: string,
  sourceKey: string,
): DetailedSettlementRequest {
  return { ...chargeRequest(account, form, today, sourceKey), paymentMethod: 'ADJUSTMENT' };
}

/** A payment's extras: only what differs from the plain payment is added. */
export function paymentExtras(
  method: string,
  day: string,
  reference: string,
  today: string,
): { txnDate?: string; bankRef?: string } {
  const ref = reference.trim().slice(0, 128);
  return {
    ...(day !== today ? { txnDate: day } : {}),
    ...(ref && methodTakesReference(method) ? { bankRef: ref } : {}),
  };
}

/** The texts of the screen for a kind and a side. */
export function adjustWords(
  kind: AdjustKind,
  vendor: boolean,
  who: { name: string; amount: string },
) {
  if (kind === 'charge') {
    return {
      title: t('adjust.chargeTitle'),
      line: vendor ? t('adjust.chargeVendorLine') : t('adjust.chargeCustomerLine'),
      amount: t('adjust.chargeAmount'),
      note: t('adjust.note'),
      save: t('adjust.chargeSave'),
      question: vendor
        ? t('adjust.chargeVendorQuestion', who)
        : t('adjust.chargeCustomerQuestion', who),
    };
  }
  return {
    title: t('adjust.writeOffTitle'),
    line: vendor ? t('adjust.writeOffVendorLine') : t('adjust.writeOffCustomerLine'),
    amount: t('adjust.writeOffAmount'),
    note: t('adjust.reason'),
    save: t('adjust.writeOffSave'),
    question: vendor
      ? t('adjust.writeOffVendorQuestion', who)
      : t('adjust.writeOffCustomerQuestion', who),
  };
}
