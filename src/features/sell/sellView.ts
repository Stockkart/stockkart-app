/**
 * Sell's pure rules for the parts the web's Scan & Sell has beyond − / +: a line's price, extra
 * discount and free items (`lineEditFrom`), delivery and other charges (`chargesFrom`), and the
 * other open bills this user has set aside (`heldBills`). The server prices every change; these
 * only read what was typed and say what to send.
 */
import type { CartLine, CartResponse, OpenBillSummary, PricingRate } from '../../api/contracts';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { lineFree, type BillCharges, type LineEdit } from './billController';
import { parseAmount } from './payView';

/** A line's second line: the price of one, then its discount and free items when it has them. */
export function lineTerms(line: CartLine): string {
  const free = lineFree(line);
  const discount = Number(line.saleAdditionalDiscount) || 0;
  return dotJoin(
    t('sell.each', { price: rupees(line.priceToRetail) }),
    discount > 0 ? t('sellLine.offShort', { percent: discount }) : null,
    free ? t('sellLine.freeShort', { payFor: free.payFor, free: free.free }) : null,
  );
}

/** What the line sheet's boxes hold. */
export interface LineForm {
  price: string;
  discount: string;
  payFor: string;
  free: string;
}

const text = (value: number | null | undefined) => (value ? String(value) : '');

export function lineFormOf(line: CartLine): LineForm {
  const free = lineFree(line);
  return {
    price: line.priceToRetail == null ? '' : String(line.priceToRetail),
    discount: text(Number(line.saleAdditionalDiscount) || 0),
    payFor: text(free?.payFor),
    free: text(free?.free),
  };
}

export type LineProblem = 'price' | 'discount' | 'free';

const whole = (raw: string) => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null);

/**
 * What to send for the boxes as typed: only the parts that differ from the line. Problems: a price
 * that is not an amount, a discount outside 0 to 100, free items with only one of the two numbers
 * (the server needs both, each 1 or more).
 */
export function lineEditFrom(
  line: CartLine,
  form: LineForm,
): { edit: LineEdit | null; problems: Partial<Record<LineProblem, true>> } {
  const problems: Partial<Record<LineProblem, true>> = {};
  const edit: LineEdit = {};

  const price = parseAmount(form.price);
  if (price == null) problems.price = true;
  else if (Math.abs(price - (Number(line.priceToRetail) || 0)) > 0.0001) edit.price = price;

  const before = Number(line.saleAdditionalDiscount) || 0;
  const discount = form.discount.trim() === '' ? 0 : parseAmount(form.discount);
  if (discount == null || discount > 100) problems.discount = true;
  else if (Math.abs(discount - before) > 0.0001) edit.discountPercent = discount;

  const had = lineFree(line);
  const blank = form.payFor.trim() === '' && form.free.trim() === '';
  if (blank) {
    if (had) edit.free = null;
  } else {
    const payFor = whole(form.payFor);
    const free = whole(form.free);
    if (!payFor || !free) problems.free = true;
    else if (!had || had.payFor !== payFor || had.free !== free) edit.free = { payFor, free };
  }

  if (Object.keys(problems).length > 0) return { edit: null, problems };
  return { edit: Object.keys(edit).length > 0 ? edit : null, problems };
}

/** A batch's named rates as choices for a line: a rule rate goes by name, a hand-typed one by price. */
export function rateChoices(
  rates: readonly PricingRate[] | null | undefined,
): Array<{ name: string; price: number; edit: LineEdit }> {
  return (rates ?? [])
    .filter((r) => r?.name?.trim() && r.price != null)
    .map((r) => ({
      name: r.name.trim(),
      price: r.price,
      edit: r.base ? { rateName: r.name.trim() } : { price: r.price },
    }));
}

// --- charges ---

export interface ChargesForm {
  delivery: string;
  other: string;
}

export function chargesFormOf(bill: Pick<CartResponse, 'deliveryCharge' | 'otherCharges'>) {
  return { delivery: text(bill.deliveryCharge), other: text(bill.otherCharges) };
}

export type ChargeProblem = 'delivery' | 'other';

/** What to send: each charge that changed; an emptied box sends 0, which removes the charge. */
export function chargesFrom(
  bill: Pick<CartResponse, 'deliveryCharge' | 'otherCharges'>,
  form: ChargesForm,
): { charges: BillCharges | null; problems: Partial<Record<ChargeProblem, true>> } {
  const problems: Partial<Record<ChargeProblem, true>> = {};
  const charges: BillCharges = {};
  const read = (raw: string) => (raw.trim() === '' ? 0 : parseAmount(raw));
  const delivery = read(form.delivery);
  const other = read(form.other);
  if (delivery == null) problems.delivery = true;
  else if (Math.abs(delivery - (Number(bill.deliveryCharge) || 0)) > 0.0001)
    charges.delivery = delivery;
  if (other == null) problems.other = true;
  else if (Math.abs(other - (Number(bill.otherCharges) || 0)) > 0.0001) charges.other = other;
  if (Object.keys(problems).length > 0) return { charges: null, problems };
  return { charges: Object.keys(charges).length > 0 ? charges : null, problems };
}

/** The charges row's second line: what is on the bill, or that there is none. */
export function chargesLine(bill: Pick<CartResponse, 'deliveryCharge' | 'otherCharges'> | null) {
  const delivery = Number(bill?.deliveryCharge) || 0;
  const other = Number(bill?.otherCharges) || 0;
  if (delivery <= 0 && other <= 0) return t('sellCharges.none');
  return dotJoin(
    delivery > 0 ? t('sellCharges.deliveryShort', { amount: rupees(delivery) }) : null,
    other > 0 ? t('sellCharges.otherShort', { amount: rupees(other) }) : null,
  );
}

// --- held bills ---

/**
 * The bills set aside: this user's open bills with items, without the one on screen and without
 * cafe table bills (those live on the tables board).
 */
export function heldBills(
  open: readonly OpenBillSummary[],
  currentId: string | null | undefined,
): OpenBillSummary[] {
  return open.filter(
    (b) => b.purchaseId !== currentId && !b.tableBill && (Number(b.itemCount) || 0) > 0,
  );
}

/** A held bill's name: the customer when it has one ("Guest" is the server's word for none). */
export function heldBillName(bill: Pick<OpenBillSummary, 'customerName'>): string {
  const name = bill.customerName?.trim();
  return name && name !== 'Guest' ? name : t('held.noCustomer');
}
