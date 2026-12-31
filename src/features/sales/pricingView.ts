/**
 * Pricing's pure rules. Which of the three prices this user may change follows the server's own
 * check (`RbacService.validateProductSearchFieldUpdates`): the owner may change all; anyone else
 * needs `productSearch.canEdit`, and with `PERMISSION_BASED` each field must be in
 * `editableFields`. Cost also needs the row to carry the cost (it is left out for roles that may
 * not see it). A batch with no `pricingId` is an old one whose prices are set on the computer.
 *
 * Save sends only the fields that changed (`PUT /inventory/{id}`), so the server never sees a
 * field this user may not edit.
 */
import type { InventoryItem, PriceUpdate, PricingRate, ShopAccess } from '../../api/contracts';

export type PriceField = 'priceToRetail' | 'maximumRetailPrice' | 'costPrice';

export const PRICE_FIELDS: readonly PriceField[] = [
  'priceToRetail',
  'maximumRetailPrice',
  'costPrice',
];

/** The fields the server would let this user send. */
export function grantedPriceFields(access: ShopAccess | null | undefined): PriceField[] {
  if (!access) return [];
  if (access.owner) return [...PRICE_FIELDS];
  const ps = access.productSearch;
  if (!ps?.canEdit) return [];
  // The server reads the mode only (not `canEditAll`).
  if (ps.editMode === 'FULL_EDIT') return [...PRICE_FIELDS];
  const allowed = new Set(ps.editableFields ?? []);
  return PRICE_FIELDS.filter((f) => allowed.has(f));
}

/** The fields shown as boxes for this batch. */
export function editablePriceFields(
  access: ShopAccess | null | undefined,
  item: Pick<InventoryItem, 'pricingId' | 'costPrice'>,
): PriceField[] {
  if (!item.pricingId) return [];
  return grantedPriceFields(access).filter((f) => f !== 'costPrice' || item.costPrice != null);
}

export type PriceForm = Partial<Record<PriceField, string>>;

/** The boxes filled from the batch. */
export function priceFormOf(item: Pick<InventoryItem, PriceField>): PriceForm {
  const text = (v: number | null | undefined) => (v == null ? '' : String(v));
  return {
    priceToRetail: text(item.priceToRetail),
    maximumRetailPrice: text(item.maximumRetailPrice),
    costPrice: text(item.costPrice),
  };
}

export type PriceProblem = 'missing' | 'notNumber';

/**
 * What to send: the fields shown whose number changed. A box left empty or not a number ≥ 0 with
 * at most two decimals is a problem (a price cannot be emptied).
 */
export function priceChanges(
  item: Pick<InventoryItem, PriceField>,
  form: PriceForm,
  fields: readonly PriceField[],
): { update: PriceUpdate; problems: Partial<Record<PriceField, PriceProblem>> } {
  const update: PriceUpdate = {};
  const problems: Partial<Record<PriceField, PriceProblem>> = {};
  for (const field of fields) {
    const raw = (form[field] ?? '').replace(/[,\s₹]/g, '');
    if (raw === '') {
      problems[field] = 'missing';
      continue;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
      problems[field] = 'notNumber';
      continue;
    }
    const value = Number(raw);
    const before = item[field];
    if (before == null || Math.abs(Number(before) - value) > 0.0001) update[field] = value;
  }
  return { update, problems };
}

/** The price a row shows as "Sell": what a bill charges (default rate), else the PTR. */
export function sellPrice(item: Pick<InventoryItem, 'sellingPrice' | 'priceToRetail'>) {
  return item.sellingPrice ?? item.priceToRetail;
}

// --- parity: GST, sale discount, rates and the default rate (the web's Edit price page) ---

/** Whether the server would let this user send one product field (`grantedPriceFields`' rule). */
export function mayEditField(access: ShopAccess | null | undefined, field: string): boolean {
  if (!access) return false;
  if (access.owner) return true;
  const ps = access.productSearch;
  if (!ps?.canEdit) return false;
  if (ps.editMode === 'FULL_EDIT') return true;
  return (ps.editableFields ?? []).includes(field);
}

/** The GST rates offered as chips (the total, split evenly into SGST and CGST). */
export const GST_RATES: readonly number[] = [0, 5, 12, 18, 28];

type TaxFacts = Pick<InventoryItem, 'sgst' | 'cgst' | 'saleAdditionalDiscount'>;

/** A batch's total GST rate (SGST + CGST), or null when it has none set. */
export function gstTotalOf(item: Pick<InventoryItem, 'sgst' | 'cgst'>): number | null {
  const sgst = Number(item.sgst);
  const cgst = Number(item.cgst);
  if (item.sgst == null || item.cgst == null || !Number.isFinite(sgst) || !Number.isFinite(cgst)) {
    return null;
  }
  return Math.round((sgst + cgst) * 100) / 100;
}

/** The chips for a batch: the usual rates, plus its own rate when that is not one of them. */
export function gstChoices(item: Pick<InventoryItem, 'sgst' | 'cgst'>): number[] {
  const own = gstTotalOf(item);
  return own != null && !GST_RATES.includes(own)
    ? [...GST_RATES, own].sort((a, b) => a - b)
    : [...GST_RATES];
}

export interface TaxForm {
  /** The chosen total GST rate, or null to leave it as it is. */
  gst: number | null;
  /** Sale discount in percent as typed; empty means none. */
  discount: string;
}

export function taxFormOf(item: TaxFacts): TaxForm {
  return {
    gst: gstTotalOf(item),
    discount: item.saleAdditionalDiscount ? String(item.saleAdditionalDiscount) : '',
  };
}

/**
 * What to send for GST and the sale discount: only what changed and only what this user may edit.
 * A new GST rate is sent as two equal halves (`sgst`, `cgst`, as text, like the web); an emptied
 * discount is cleared through `clearFields`.
 */
export function taxChanges(
  item: TaxFacts,
  form: TaxForm,
  may: { gst: boolean; discount: boolean },
): { update: PriceUpdate; problems: { discount?: true } } {
  const update: PriceUpdate = {};
  const problems: { discount?: true } = {};
  if (may.gst && form.gst != null && form.gst !== gstTotalOf(item)) {
    const half = String(Math.round((form.gst / 2) * 100) / 100);
    update.sgst = half;
    update.cgst = half;
  }
  if (may.discount) {
    const before = Number(item.saleAdditionalDiscount) || 0;
    const raw = form.discount.replace(/[%\s]/g, '');
    if (raw === '') {
      if (before > 0) update.clearFields = ['saleAdditionalDiscount'];
    } else if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) > 100) {
      problems.discount = true;
    } else if (Math.abs(Number(raw) - before) > 0.0001) {
      update.saleAdditionalDiscount = Number(raw);
    }
  }
  return { update, problems };
}

/** The built-in choices of "a bill uses"; any other name is one of the batch's rates. */
export const BUILT_IN_RATES = ['priceToRetail', 'maximumRetailPrice', 'costPrice'] as const;

/** A rate made by a rate rule (set up on the computer); its price is not typed here. */
export function isRuleRate(rate: Pick<PricingRate, 'base'>): boolean {
  return Boolean(rate.base);
}

export type RateProblem = 'name' | 'nameTaken' | 'price';

/**
 * The rate list after adding or changing a hand-typed rate (`index` null adds one). The server
 * takes the whole list each time. A name must be new and not one of the built-in prices.
 */
export function withRate(
  rates: readonly PricingRate[],
  index: number | null,
  name: string,
  priceText: string,
): { rates: PricingRate[] | null; problems: Partial<Record<RateProblem, true>> } {
  const problems: Partial<Record<RateProblem, true>> = {};
  const clean = name.trim();
  const reserved = ['mrp', 'ptr', 'cost', ...BUILT_IN_RATES.map((n) => n.toLowerCase())];
  if (clean === '' || reserved.includes(clean.toLowerCase())) problems.name = true;
  else if (rates.some((r, i) => i !== index && r.name.trim().toLowerCase() === clean.toLowerCase()))
    problems.nameTaken = true;
  const raw = priceText.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) problems.price = true;
  if (Object.keys(problems).length > 0) return { rates: null, problems };
  const rate: PricingRate = { name: clean, price: Number(raw) };
  const next = rates.map((r) => (isRuleRate(r) ? r : { name: r.name, price: r.price }));
  if (index == null) next.push(rate);
  else next[index] = rate;
  return { rates: next, problems };
}

/** The rate list without one hand-typed rate. */
export function withoutRate(rates: readonly PricingRate[], index: number): PricingRate[] {
  return rates
    .filter((_, i) => i !== index)
    .map((r) => (isRuleRate(r) ? r : { name: r.name, price: r.price }));
}

/**
 * The `PATCH /pricing/{id}` body that removes one hand-typed rate. When the removed rate is the
 * one bills use, bills go back to the selling price in the same request; and the server reads an
 * empty rate list as "nothing sent", so the default rate goes along with it.
 */
export function removeRatePatch(
  pricing: { rates: readonly PricingRate[] | null; defaultRate: string | null },
  index: number,
): { rates: PricingRate[]; defaultRate?: string } {
  const all = pricing.rates ?? [];
  const rates = withoutRate(all, index);
  const removed = all[index]?.name;
  const current = pricing.defaultRate || 'priceToRetail';
  if (removed !== undefined && removed === pricing.defaultRate) {
    return { rates, defaultRate: 'priceToRetail' };
  }
  return rates.length === 0 ? { rates, defaultRate: current } : { rates };
}
