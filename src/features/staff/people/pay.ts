/**
 * A person's pay as the phone shows and changes it: the pay changes newest first, each with the
 * month it starts in, and the "change pay" form (month, pay type, amount, and for a monthly or
 * yearly pay an own split into Basic, HRA and fixed allowances). The checks are the ones
 * `EmployeeValidator.validateRevision` and `SalaryStructures.validate` make, so a typo shows at
 * once; the split's rupee amounts are the server's to work out (the payslip shows them). Pure.
 */
import type { PayType } from '../../../api/contracts';
import type {
  AddSalaryRevisionRequest,
  SalaryRevision,
  SalaryStructure,
} from '../../../api/staffPeopleCalls';
import { t, tn } from '../../../i18n';
import { rupees } from '../../../lib/money';
import { salaryAmountOf } from '../employeeForm';
import { addPeriod, periodLabel } from '../payroll';

/** `SalaryStructures.MAX_ALLOWANCES` / the allowance name's length. */
export const ALLOWANCES_MAX = 10;
export const ALLOWANCE_NAME_MAX = 40;

/** "₹ 15,000.00 a month", "… a day", "… a year". */
export function payText(payType: PayType | null, amount: number | null): string {
  if (!payType || amount == null) return t('staffPersonPay.notSet');
  const money = rupees(amount);
  if (payType === 'DAILY') return t('staffPersonPay.daily', { amount: money });
  if (payType === 'ANNUAL') return t('staffPersonPay.yearly', { amount: money });
  return t('staffPersonPay.monthly', { amount: money });
}

/** "Salary per month", "Wage per day", "CTC per year": the amount box's label. */
export function amountLabel(payType: PayType): string {
  if (payType === 'DAILY') return t('staffPersonPay.amountDaily');
  if (payType === 'ANNUAL') return t('staffPersonPay.amountYearly');
  return t('staffPersonPay.amountMonthly');
}

/** Newest first (`YYYY-MM` sorts as a date). */
export function revisionsNewestFirst(
  revisions: readonly SalaryRevision[] | null | undefined,
): SalaryRevision[] {
  return [...(revisions ?? [])].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
}

/** "Own split: Basic 40%, HRA 50%, 1 allowance", "Shop's split" or "One amount". */
export function splitLine(revision: SalaryRevision, shopSplits: boolean): string {
  if (revision.payType === 'DAILY') return t('staffPersonPay.oneAmount');
  const own = revision.structure;
  if (!own) return shopSplits ? t('staffPersonPay.shopSplit') : t('staffPersonPay.oneAmount');
  const allowances = own.allowances?.length ?? 0;
  return t('staffPersonPay.ownSplit', {
    parts: [
      t('staffPersonPay.basicPart', { percent: own.basicPercent }),
      own.hraPercent ? t('staffPersonPay.hraPart', { percent: own.hraPercent }) : null,
      allowances ? tn('staffPersonPay.allowanceCount', allowances) : null,
    ]
      .filter(Boolean)
      .join(', '),
  });
}

export interface MonthChoice {
  period: string;
  label: string;
}

/**
 * The months a pay change may start in, offered newest first: three months ahead, this month and
 * the twelve before it, never before the month the person joined. (The server refuses a month
 * whose salary is finalised; its sentence is shown.)
 */
export function payMonthChoices(currentPeriod: string, joinDate: string | null): MonthChoice[] {
  const joinMonth = joinDate ? joinDate.slice(0, 7) : null;
  const months: MonthChoice[] = [];
  for (let n = 3; n >= -12; n -= 1) {
    const period = addPeriod(currentPeriod, n);
    if (joinMonth && period < joinMonth) continue;
    months.push({ period, label: periodLabel(period) });
  }
  return months;
}

export interface AllowanceDraft {
  name: string;
  amount: string;
}

/** The change-pay form: numbers stay text until saved. */
export interface PayChangeValues {
  month: string;
  payType: PayType;
  amount: string;
  /** This person gets their own split (monthly and yearly pay only). */
  ownSplit: boolean;
  basicPercent: string;
  hraPercent: string;
  allowances: AllowanceDraft[];
}

/** What a shop starts from when it has no split of its own (the web's default). */
const DEFAULT_SPLIT: SalaryStructure = { basicPercent: 50, hraPercent: 0, allowances: [] };

/**
 * The form as the desktop opens it: this month, the current pay type, an empty amount, and the
 * person's latest own split (or the shop's, or 50% Basic) ready in the split boxes.
 */
export function payChangeStart(
  currentPeriod: string,
  payType: PayType | null,
  revisions: readonly SalaryRevision[] | null | undefined,
  shop: SalaryStructure | null | undefined,
): PayChangeValues {
  const latest = revisionsNewestFirst(revisions)[0]?.structure ?? null;
  const from = latest ?? shop ?? DEFAULT_SPLIT;
  return {
    month: currentPeriod,
    payType: payType ?? 'MONTHLY',
    amount: '',
    ownSplit: Boolean(latest),
    basicPercent: String(from.basicPercent),
    hraPercent: String(from.hraPercent ?? 0),
    allowances: (from.allowances ?? []).map((a) => ({ name: a.name, amount: String(a.amount) })),
  };
}

export type PayChangeField = 'month' | 'amount' | 'basicPercent' | 'hraPercent' | 'allowances';
export type PayChangeProblems = Partial<Record<PayChangeField, string>>;

const wholePercent = (text: string): number | null =>
  /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;

/** The split is sent only for a monthly or yearly pay with "own split" chosen. */
export function sendsSplit(v: PayChangeValues): boolean {
  return v.ownSplit && v.payType !== 'DAILY';
}

export function payChangeProblems(v: PayChangeValues): PayChangeProblems {
  const problems: PayChangeProblems = {};
  if (!/^\d{4}-\d{2}$/.test(v.month)) problems.month = t('staffPersonPay.monthNeeded');
  if (salaryAmountOf(v.amount) == null) problems.amount = t('staffPersonPay.amountWrong');
  if (!sendsSplit(v)) return problems;
  const basic = wholePercent(v.basicPercent);
  const hra = v.hraPercent.trim() === '' ? 0 : wholePercent(v.hraPercent);
  if (basic == null || basic < 1 || basic > 100)
    problems.basicPercent = t('staffPersonPay.basicWrong');
  if (hra == null || hra > 100) problems.hraPercent = t('staffPersonPay.hraWrong');
  else if (basic != null && basic * (100 + hra) > 10000)
    problems.hraPercent = t('staffPersonPay.basicHraTooMuch');
  const seen = new Set<string>();
  for (const a of v.allowances) {
    const name = a.name.trim();
    if (!name || name.length > ALLOWANCE_NAME_MAX) {
      problems.allowances = t('staffPersonPay.allowanceNameWrong', { max: ALLOWANCE_NAME_MAX });
      break;
    }
    if (seen.has(name.toLowerCase())) {
      problems.allowances = t('staffPersonPay.allowanceTwice', { name });
      break;
    }
    seen.add(name.toLowerCase());
    if (salaryAmountOf(a.amount) == null) {
      problems.allowances = t('staffPersonPay.allowanceAmountWrong', { name });
      break;
    }
  }
  return problems;
}

/** The request, built after the checks pass. No own split = `structure: null` (the shop's). */
export function payChangeBody(v: PayChangeValues): AddSalaryRevisionRequest {
  return {
    effectiveFrom: v.month,
    payType: v.payType,
    amount: salaryAmountOf(v.amount) ?? 0,
    structure: sendsSplit(v)
      ? {
          basicPercent: Number(v.basicPercent.trim()),
          hraPercent: v.hraPercent.trim() === '' ? 0 : Number(v.hraPercent.trim()),
          allowances: v.allowances.map((a) => ({
            name: a.name.trim(),
            amount: salaryAmountOf(a.amount) ?? 0,
          })),
        }
      : null,
  };
}

/** Saving this month replaces a change already set from it; else earlier months keep the old pay. */
export function monthNote(
  month: string,
  revisions: readonly SalaryRevision[] | null | undefined,
): string {
  const label = periodLabel(month);
  return (revisions ?? []).some((r) => r.effectiveFrom === month)
    ? t('staffPersonPay.replaces', { month: label })
    : t('staffPersonPay.keepsOld', { month: label });
}

/** What happens to the split, said under the choice (the amounts come on the payslip). */
export function splitNote(v: PayChangeValues, shop: SalaryStructure | null | undefined): string {
  if (v.payType === 'DAILY') return t('staffPersonPay.dailyOneAmount');
  if (v.ownSplit) return t('staffPersonPay.ownSplitNote');
  return shop?.enabled ? t('staffPersonPay.usesShopSplit') : t('staffPersonPay.shopOneAmount');
}
