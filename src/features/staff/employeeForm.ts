/**
 * A person's record as the phone sends it. The add form asks for the basics (name, code,
 * designation, phone, email, join date) and, for a login that sees salaries, the first pay and
 * the Team login to link; every other topic (hours, payment, PF) has its own small screen.
 *
 * Why every edit is built from the stored record (`EmployeeService.java:383-444, 937-964`): `PUT
 * /hr/employees/{id}` replaces the whole record. A missing hours or break field clears it, a null
 * payment method becomes CASH, a masked bank number fails, pay must come as null ("Use a salary
 * revision to change pay"), and the `revision` read last must come back (a stale one is a 409).
 * So a screen passes only what it changes to `employeePatchBody`, which starts from the full
 * detail read (`GET /hr/employees/{id}`, unmasked for VIEW_SALARIES). Pure.
 */
import type {
  Employee,
  EmployeeStatutory,
  HrPaymentMethod,
  PayType,
  SaveEmployeeRequest,
} from '../../api/contracts';
import { t } from '../../i18n';

export interface EmployeeFormValues {
  name: string;
  code: string;
  designation: string;
  phone: string;
  email: string;
  joinDate: string;
}

export function emptyEmployeeForm(today: string): EmployeeFormValues {
  return { name: '', code: '', designation: '', phone: '', email: '', joinDate: today };
}

export function formOf(employee: Employee): EmployeeFormValues {
  return {
    name: employee.name ?? '',
    code: employee.code ?? '',
    designation: employee.designation ?? '',
    phone: employee.phone ?? '',
    email: employee.email ?? '',
    joinDate: employee.joinDate ?? '',
  };
}

export type EmployeeFormProblems = Partial<Record<keyof EmployeeFormValues, string>>;

/** The checks the server makes too (`EmployeeValidator.java:43-89`), so a typo shows at once. */
export function employeeFormProblems(values: EmployeeFormValues): EmployeeFormProblems {
  const problems: EmployeeFormProblems = {};
  if (!values.name.trim()) problems.name = t('staffForm.nameNeeded');
  if (!values.joinDate) problems.joinDate = t('staffForm.joinDateNeeded');
  const phone = values.phone.trim();
  if (phone && !/^\+?[0-9][0-9 -]{5,18}$/.test(phone)) problems.phone = t('staffForm.phoneWrong');
  const email = values.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    problems.email = t('staffForm.emailWrong');
  const code = values.code.trim();
  if (code && !/^[A-Za-z0-9][A-Za-z0-9_/-]{0,19}$/.test(code))
    problems.code = t('staffForm.codeWrong');
  return problems;
}

const blank = (text: string) => (text.trim() ? text.trim() : null);

/** The first pay and the login chosen on the add form (both need VIEW_SALARIES on the server). */
export interface EmployeeCreateExtras {
  payType?: PayType | null;
  /** The amount as typed; empty = pay is added later. */
  salaryAmount?: string;
  userId?: string | null;
}

/** "12000.50" → 12000.5; null unless more than 0, at most 1 crore, at most two decimals. */
export function salaryAmountOf(text: string): number | null {
  const typed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(typed)) return null;
  const amount = Number(typed);
  return amount > 0 && amount <= 10_000_000 ? amount : null;
}

/**
 * A new person: the basics, and with VIEW_SALARIES the first pay (from the join month) and the
 * login to link. A blank code gets the next EMP-nnn. Hours, payment and PF start empty.
 */
export function employeeCreateBody(
  values: EmployeeFormValues,
  extras: EmployeeCreateExtras = {},
  canSeeSalaries = false,
): SaveEmployeeRequest {
  const amount = canSeeSalaries ? salaryAmountOf(extras.salaryAmount ?? '') : null;
  return {
    name: values.name.trim(),
    code: blank(values.code),
    designation: blank(values.designation),
    phone: blank(values.phone),
    email: blank(values.email),
    joinDate: values.joinDate,
    userId: canSeeSalaries ? extras.userId ?? null : null,
    workStart: null,
    workEnd: null,
    breakStart: null,
    breakMinutes: null,
    breakBufferMinutes: null,
    awayAlertsExempt: null,
    payType: amount != null ? extras.payType ?? 'MONTHLY' : null,
    salaryAmount: amount,
    salaryEffectiveFrom: null,
    paymentMethod: null,
    bankAccountNumber: null,
    ifsc: null,
    upiId: null,
    statutory: null,
    revision: null,
  };
}

/**
 * What one screen may change about a person. A field left out is sent back as stored; `null`
 * clears it (the server's rule for hours, break, phone and designation).
 */
export interface EmployeePatch {
  name?: string;
  code?: string | null;
  designation?: string | null;
  phone?: string | null;
  email?: string | null;
  joinDate?: string;
  /** The linked login; null unlinks. Needs VIEW_SALARIES on the server. */
  userId?: string | null;
  workStart?: string | null;
  workEnd?: string | null;
  breakStart?: string | null;
  breakMinutes?: number | null;
  breakBufferMinutes?: number | null;
  awayAlertsExempt?: boolean;
  paymentMethod?: HrPaymentMethod;
  bankAccountNumber?: string | null;
  ifsc?: string | null;
  upiId?: string | null;
  statutory?: EmployeeStatutory;
}

/** The fields only a login that sees salaries may send. */
type PayKey = 'paymentMethod' | 'bankAccountNumber' | 'ifsc' | 'upiId' | 'statutory';

/**
 * The full-record body of `PUT /hr/employees/{id}` for a change of some fields: the stored record
 * (the detail read) with only the patch's fields overwritten, pay always null, and the `revision`
 * that was read. Without VIEW_SALARIES (or when the server hid pay) the payment and PF fields go
 * as null (the server keeps them; anything else is a 403, and a masked account number would fail
 * its check), the email goes back as stored and the login link is never touched.
 */
export function employeePatchBody(
  stored: Employee,
  patch: EmployeePatch,
  canSeeSalaries: boolean,
): SaveEmployeeRequest {
  const salaries = canSeeSalaries && !stored.payHidden;
  const has = (key: keyof EmployeePatch) => Object.prototype.hasOwnProperty.call(patch, key);
  const pick = <K extends keyof EmployeePatch & keyof Employee>(key: K) =>
    (has(key) ? patch[key] : stored[key]) as Employee[K];
  const pay = <K extends PayKey>(key: K) => (salaries ? pick(key) : null);
  return {
    name: (patch.name ?? stored.name).trim(),
    code: pick('code') ?? stored.code,
    designation: pick('designation'),
    phone: pick('phone'),
    email: salaries ? pick('email') : stored.email,
    joinDate: patch.joinDate ?? stored.joinDate ?? '',
    userId: canSeeSalaries ? pick('userId') : stored.userId,
    workStart: pick('workStart'),
    workEnd: pick('workEnd'),
    breakStart: pick('breakStart'),
    breakMinutes: pick('breakMinutes'),
    breakBufferMinutes: pick('breakBufferMinutes'),
    awayAlertsExempt: pick('awayAlertsExempt'),
    payType: null,
    salaryAmount: null,
    salaryEffectiveFrom: null,
    paymentMethod: pay('paymentMethod'),
    bankAccountNumber: pay('bankAccountNumber'),
    ifsc: pay('ifsc'),
    upiId: pay('upiId'),
    statutory: pay('statutory'),
    revision: stored.revision,
  };
}

/** An edit of the basics: the stored record with the six basics overwritten. */
export function employeeEditBody(
  stored: Employee,
  values: EmployeeFormValues,
  canSeeSalaries: boolean,
): SaveEmployeeRequest {
  return employeePatchBody(
    stored,
    {
      name: values.name,
      code: blank(values.code),
      designation: blank(values.designation),
      phone: blank(values.phone),
      email: blank(values.email),
      joinDate: values.joinDate,
    },
    canSeeSalaries,
  );
}

/** A 10-digit Indian mobile number for the call and WhatsApp links, or null (Team app's rule). */
export function dialDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return ten.length === 10 ? ten : null;
}
