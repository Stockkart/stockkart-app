/**
 * The Pay screen's pure rules: one way of paying, or two (the web's Cash + Online, Online + Credit,
 * Credit + Cash). The cashier types how much goes on the first way; the rest of the server's total
 * goes on the second, so the two always add up to the amount due. No bill figure is worked out
 * here: the total is the server's, and the change to give back is asked from the server
 * (`POST /cart/cash-change`).
 */
import type { PaymentAmounts, PaymentMethod, TenderMethod } from '../../api/contracts';
import { paymentSplit, splitAmounts, splitMethod } from './billController';

export const PAY_METHODS: readonly PaymentMethod[] = ['CASH', 'ONLINE', 'CREDIT'];

/** A typed amount: digits with at most two decimals (commas, spaces and ₹ are ignored). */
export function parseAmount(text: string): number | null {
  const raw = text.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  return Number(raw);
}

/** The ways the rest can be paid once the first is chosen. */
export function secondMethods(first: PaymentMethod): PaymentMethod[] {
  return PAY_METHODS.filter((m) => m !== first);
}

export type PayProblem = 'splitAmount' | 'cashReceived';

export interface PayPlan {
  /** What `PUT /cart/status` gets as `paymentMethod`. */
  method: TenderMethod;
  amounts: PaymentAmounts;
  /** Sent only when the customer handed over more than the cash due. */
  cashReceived?: number;
  /** True when part of the bill goes on the customer's credit (needs a saved customer). */
  usesCredit: boolean;
  problems: Partial<Record<PayProblem, true>>;
}

export interface PayInput {
  first: PaymentMethod;
  /** Null: the whole amount on `first`. */
  second: PaymentMethod | null;
  total: number;
  /** What was typed for the first way when the payment is split. */
  firstText: string;
  /** What was typed in "Cash given by the customer"; empty means exact cash. */
  receivedText: string;
}

export function payPlan(input: PayInput): PayPlan {
  const problems: PayPlan['problems'] = {};
  let method: TenderMethod = input.first;
  let amounts = paymentSplit(input.first, input.total);
  if (input.second) {
    const typed = parseAmount(input.firstText);
    const split =
      typed == null ? null : splitAmounts(input.first, input.second, input.total, typed);
    const name = splitMethod(input.first, input.second);
    if (split && name) {
      method = name;
      amounts = split;
    } else {
      problems.splitAmount = true;
    }
  }
  let cashReceived: number | undefined;
  if (amounts.cashAmount > 0 && input.receivedText.trim() !== '') {
    const received = parseAmount(input.receivedText);
    if (received == null || received < amounts.cashAmount) problems.cashReceived = true;
    else if (received > amounts.cashAmount) cashReceived = received;
  }
  return {
    method,
    amounts,
    ...(cashReceived !== undefined ? { cashReceived } : {}),
    usesCredit: amounts.creditAmount > 0,
    problems,
  };
}

/** The amount on one way, for the "rest" line and the button. */
export function amountOn(amounts: PaymentAmounts, method: PaymentMethod): number {
  return method === 'CASH'
    ? amounts.cashAmount
    : method === 'ONLINE'
    ? amounts.onlineAmount
    : amounts.creditAmount;
}
