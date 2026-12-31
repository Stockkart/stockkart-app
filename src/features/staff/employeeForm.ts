/**
 * The phone's employee form: the basics only (name, code, designation, phone, email, join date).
 * Everything else about a person (own hours and break, pay, payment method, PF/ESI) is set on the
 * computer, and an edit sends it back exactly as stored.
 *
 * Why the edit is built this way (`EmployeeService.java:377-444, 908-938`): `PUT
 * /hr/employees/{id}` replaces the whole record. A missing hours or break field clears it, a null
 * payment method becomes CASH, a masked bank number fails, pay must come as null ("Use a salary
 * revision to change pay"), and the `revision` read last must come back (a stale one is a 409).
 * So the body starts from the full detail read (`GET /hr/employees/{id}`, unmasked for VIEW_SALARIES)
 * and overwrites only the six basics. Pure.
 */
import type { Employee, SaveEmployeeRequest } from '../../api/contracts';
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

/** A new person: the basics, no pay (pay is set on the computer). A blank code gets the next EMP-nnn. */
export function employeeCreateBody(values: EmployeeFormValues): SaveEmployeeRequest {
  return {
    name: values.name.trim(),
    code: blank(values.code),
    designation: blank(values.designation),
    phone: blank(values.phone),
    email: blank(values.email),
    joinDate: values.joinDate,
    userId: null,
    workStart: null,
    workEnd: null,
    breakStart: null,
    breakMinutes: null,
    breakBufferMinutes: null,
    awayAlertsExempt: null,
    payType: null,
    salaryAmount: null,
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
 * An edit: the stored record (the detail read) with the six basics overwritten. Without
 * VIEW_SALARIES the payment fields must be null (the server keeps them) and the email must be the
 * stored one (any other value is a 403), so it is sent back as read.
 */
export function employeeEditBody(
  stored: Employee,
  values: EmployeeFormValues,
  canSeeSalaries: boolean,
): SaveEmployeeRequest {
  const salaries = canSeeSalaries && !stored.payHidden;
  return {
    name: values.name.trim(),
    code: blank(values.code) ?? stored.code,
    designation: blank(values.designation),
    phone: blank(values.phone),
    email: salaries ? blank(values.email) : stored.email,
    joinDate: values.joinDate,
    userId: stored.userId,
    workStart: stored.workStart,
    workEnd: stored.workEnd,
    breakStart: stored.breakStart,
    breakMinutes: stored.breakMinutes,
    breakBufferMinutes: stored.breakBufferMinutes,
    awayAlertsExempt: stored.awayAlertsExempt,
    payType: null,
    salaryAmount: null,
    salaryEffectiveFrom: null,
    paymentMethod: salaries ? stored.paymentMethod : null,
    bankAccountNumber: salaries ? stored.bankAccountNumber : null,
    ifsc: salaries ? stored.ifsc : null,
    upiId: salaries ? stored.upiId : null,
    statutory: stored.statutory,
    revision: stored.revision,
  };
}

/** A 10-digit Indian mobile number for the call and WhatsApp links, or null (Team app's rule). */
export function dialDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return ten.length === 10 ? ten : null;
}
