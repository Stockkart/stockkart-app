/**
 * Correcting a purchase bill's header against the paper bill (the web's "Amend" on Purchase
 * invoices): shipping, other charges, bill discount and round off, with a reason the server
 * requires. Only what changed is sent; the server works out the new tax and total
 * (`POST …/amend-preview` shows them before saving, `PATCH …/{id}` saves). The lines are not
 * correctable here: a wrong line is a stock correction or a return.
 */
import type {
  AmendVendorBillPreview,
  AmendVendorBillRequest,
  VendorBill,
  VendorBillFigures,
} from '../../api/contracts';

export type AmendField = 'shippingCharge' | 'otherCharges' | 'overallDiscount' | 'roundOff';

export const AMEND_FIELDS: readonly AmendField[] = [
  'shippingCharge',
  'otherCharges',
  'overallDiscount',
  'roundOff',
];

export type AmendForm = Record<AmendField, string> & { reason: string };

const text = (value: number | null | undefined) => (value ? String(value) : '');

export function amendFormOf(bill: Pick<VendorBill, AmendField>): AmendForm {
  return {
    shippingCharge: text(bill.shippingCharge),
    otherCharges: text(bill.otherCharges),
    overallDiscount: text(bill.overallDiscount),
    roundOff: text(bill.roundOff),
    reason: '',
  };
}

export type AmendProblem = AmendField | 'reason' | 'nothing';

/** An amount with at most two decimals; round off may be negative. Empty is 0. */
function read(raw: string, signed: boolean): number | null {
  const value = raw.replace(/[,\s₹]/g, '');
  if (value === '') return 0;
  const pattern = signed ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
  return pattern.test(value) ? Number(value) : null;
}

export function amendRequestFrom(
  bill: Pick<VendorBill, AmendField>,
  form: AmendForm,
): { request: AmendVendorBillRequest | null; problems: Partial<Record<AmendProblem, true>> } {
  const problems: Partial<Record<AmendProblem, true>> = {};
  const changes: Partial<Record<AmendField, number>> = {};
  for (const field of AMEND_FIELDS) {
    const value = read(form[field], field === 'roundOff');
    if (value == null) problems[field] = true;
    else if (Math.abs(value - (Number(bill[field]) || 0)) > 0.0001) changes[field] = value;
  }
  const bad = Object.keys(problems).length > 0;
  if (!bad && Object.keys(changes).length === 0) problems.nothing = true;
  if (form.reason.trim() === '') problems.reason = true;
  if (Object.keys(problems).length > 0) return { request: null, problems };
  return { request: { ...changes, reason: form.reason.trim() }, problems };
}

export type FigureKey = keyof VendorBillFigures;

/** The figures a preview shows, in reading order; only those the server says change. */
const FIGURES: readonly FigureKey[] = [
  'shippingCharge',
  'otherCharges',
  'overallDiscount',
  'roundOff',
  'chargesTax',
  'taxTotal',
  'invoiceTotal',
];

export function changedFigures(
  preview: AmendVendorBillPreview,
): Array<{ key: FigureKey; before: number; after: number }> {
  const changed = new Set(preview.changedFields ?? []);
  return FIGURES.filter((key) => changed.has(key)).map((key) => ({
    key,
    before: Number(preview.saved?.[key]) || 0,
    after: Number(preview.corrected?.[key]) || 0,
  }));
}
