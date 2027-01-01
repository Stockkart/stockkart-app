/**
 * How a person is paid (cash, bank or UPI) and their PF, ESI and professional tax details: the
 * lines the person screen shows and the two small forms, with the checks `EmployeeValidator
 * .validatePaymentDetails` / `validateStatutory` make. Both forms change only their own fields of
 * the record (`employeePatchBody`). Only a login that sees salaries gets these screens: the
 * server sends masked values to everyone else, and a masked value must never be sent back. Pure.
 */
import type { Employee, EmployeeStatutory, HrPaymentMethod } from '../../../api/contracts';
import { t } from '../../../i18n';
import { NBSP } from '../../../lib/text';
import type { EmployeePatch } from '../employeeForm';

/** The separator of a row's second line: it may break only after the dot. */
const DOT = `${NBSP}· `;

const ACCOUNT = /^[0-9]{6,18}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI = /^[\w.-]{2,}@[a-zA-Z]{2,}$/;

export function methodLabel(method: HrPaymentMethod): string {
  if (method === 'BANK') return t('staffPersonBank.bank');
  if (method === 'UPI') return t('staffPersonBank.upi');
  return t('staffPersonBank.cash');
}

/** "Bank transfer · 123456789012 · SBIN0001234", "UPI · ravi@okaxis", "Cash". */
export function paymentLine(e: Employee): string {
  if (e.paymentMethod === 'BANK')
    return [methodLabel('BANK'), e.bankAccountNumber, e.ifsc].filter(Boolean).join(DOT);
  if (e.paymentMethod === 'UPI') return [methodLabel('UPI'), e.upiId].filter(Boolean).join(DOT);
  if (e.paymentMethod === 'CASH') return methodLabel('CASH');
  return t('staffPersonBank.notSet');
}

export interface PaymentValues {
  method: HrPaymentMethod;
  account: string;
  ifsc: string;
  upi: string;
}

export function paymentOf(e: Employee): PaymentValues {
  return {
    method: e.paymentMethod ?? 'CASH',
    account: e.bankAccountNumber ?? '',
    ifsc: e.ifsc ?? '',
    upi: e.upiId ?? '',
  };
}

export type PaymentProblems = Partial<Record<'account' | 'ifsc' | 'upi', string>>;

export function paymentProblems(v: PaymentValues): PaymentProblems {
  const problems: PaymentProblems = {};
  if (v.method === 'BANK') {
    const account = v.account.trim();
    const ifsc = v.ifsc.trim().toUpperCase();
    if (!account) problems.account = t('staffPersonBank.accountNeeded');
    else if (!ACCOUNT.test(account)) problems.account = t('staffPersonBank.accountWrong');
    if (!ifsc) problems.ifsc = t('staffPersonBank.ifscNeeded');
    else if (!IFSC.test(ifsc)) problems.ifsc = t('staffPersonBank.ifscWrong');
  }
  if (v.method === 'UPI') {
    const upi = v.upi.trim();
    if (!upi) problems.upi = t('staffPersonBank.upiNeeded');
    else if (!UPI.test(upi)) problems.upi = t('staffPersonBank.upiWrong');
  }
  return problems;
}

/** Only the chosen method's details are kept; the others are cleared (as the desktop does). */
export function paymentPatch(v: PaymentValues): EmployeePatch {
  return {
    paymentMethod: v.method,
    bankAccountNumber: v.method === 'BANK' ? v.account.trim() : null,
    ifsc: v.method === 'BANK' ? v.ifsc.trim().toUpperCase() : null,
    upiId: v.method === 'UPI' ? v.upi.trim() : null,
  };
}

/** "UAN 100200300400 · Not in ESI", or "Shop rules apply" when nothing is set for the person. */
export function statutoryLine(statutory: EmployeeStatutory | null): string {
  const parts = [
    statutory?.uan ? t('staffPersonPf.uanIs', { uan: statutory.uan }) : null,
    statutory?.esiNumber ? t('staffPersonPf.esiIs', { number: statutory.esiNumber }) : null,
    statutory?.pfOptOut ? t('staffPersonPf.notInPf') : null,
    statutory?.esiOptOut ? t('staffPersonPf.notInEsi') : null,
    statutory?.ptExempt ? t('staffPersonPf.noPt') : null,
  ].filter(Boolean);
  return parts.length ? parts.join(DOT) : t('staffPersonPf.shopRules');
}

export interface StatutoryValues {
  uan: string;
  esiNumber: string;
  inPf: boolean;
  inEsi: boolean;
  paysPt: boolean;
}

export function statutoryOf(e: Employee): StatutoryValues {
  return {
    uan: e.statutory?.uan ?? '',
    esiNumber: e.statutory?.esiNumber ?? '',
    inPf: !e.statutory?.pfOptOut,
    inEsi: !e.statutory?.esiOptOut,
    paysPt: !e.statutory?.ptExempt,
  };
}

const digits = (text: string) => text.replace(/[\s-]/g, '');

export type StatutoryProblems = Partial<Record<'uan' | 'esiNumber', string>>;

export function statutoryProblems(v: StatutoryValues): StatutoryProblems {
  const problems: StatutoryProblems = {};
  const uan = digits(v.uan);
  if (uan && !/^\d{12}$/.test(uan)) problems.uan = t('staffPersonPf.uanWrong');
  const esi = digits(v.esiNumber);
  if (esi && !/^(\d{10}|\d{17})$/.test(esi)) problems.esiNumber = t('staffPersonPf.esiWrong');
  return problems;
}

export function statutoryPatch(v: StatutoryValues): EmployeePatch {
  return {
    statutory: {
      pfOptOut: !v.inPf,
      esiOptOut: !v.inEsi,
      ptExempt: !v.paysPt,
      uan: digits(v.uan) || null,
      esiNumber: digits(v.esiNumber) || null,
    },
  };
}
