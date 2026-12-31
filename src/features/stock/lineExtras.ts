/**
 * The parts of a stock line the first phone version left on the computer: the vendor's offer on
 * this delivery (free pieces or a percentage, and an extra discount), the offer the shop gives
 * its customers, other selling rates (shops that price with PTR / MRP), and reminders for this
 * batch. Held as typed text; this module turns them into the request fields and back, and says
 * what is wrong with them. Pure.
 *
 * Facts it follows (web Product Entry and `InventoryValidator`, inventory-api `main` 2fdc0593):
 * - A vendor offer is `purchaseSchemeType` `FIXED_UNITS` with `purchaseSchemePayFor` /
 *   `purchaseSchemeFree`, or `PERCENTAGE` with `purchaseSchemePercentage` (0 to 100). The
 *   customer offer uses `schemeType`, `schemePayFor` / `schemeFree`, `schemePercentage` (-100 to
 *   100). The quantity on the line is not changed by an offer: the server works out the amounts.
 * - Extra discounts are percentages: `purchaseAdditionalDiscount`, `saleAdditionalDiscount`.
 * - Other rates are `rates: [{ name, price }]` and `defaultRate` (a rate's name, or one of
 *   `priceToRetail`, `maximumRetailPrice`, `costPrice`); the web shows them only to shops that
 *   price with PTR and MRP.
 * - Reminders go as `customReminders: [{ reminderAt, endDate, notes }]` with the stock save only
 *   (an entry estimate does not keep them). `endDate` is the batch's expiry when it has one, else
 *   the reminder day, as on the web.
 */
import type { PricingStyle } from '@stockkart/shop-rules';

export type OfferKind = 'none' | 'free' | 'percent';

export interface Offer {
  kind: OfferKind;
  payFor: string;
  free: string;
  percent: string;
  /** An extra discount, in percent. */
  extraDiscount: string;
}

export interface RateTier {
  name: string;
  price: string;
}

export interface LineReminder {
  /** `yyyy-MM-dd`. */
  day: string;
  note: string;
}

export interface LineExtras {
  buy: Offer;
  sell: Offer;
  rates: RateTier[];
  /** The name of the rate used by default; empty = the shop's usual price. */
  defaultRate: string;
  reminders: LineReminder[];
}

/** The request fields this module fills (`CreateInventoryItemRequest`). */
export interface StockItemExtras {
  schemeType?: 'FIXED_UNITS' | 'PERCENTAGE' | null;
  schemePayFor?: number | null;
  schemeFree?: number | null;
  schemePercentage?: number | null;
  saleAdditionalDiscount?: number | null;
  purchaseSchemeType?: 'FIXED_UNITS' | 'PERCENTAGE' | null;
  purchaseSchemePayFor?: number | null;
  purchaseSchemeFree?: number | null;
  purchaseSchemePercentage?: number | null;
  purchaseAdditionalDiscount?: number | null;
  rates?: Array<{ name: string; price: number }> | null;
  defaultRate?: string | null;
  customReminders?: Array<{ reminderAt: string; endDate: string; notes?: string }>;
}

/** Estimate-line fields the phone only carries (see `DraftLine.carry`). */
export const CARRIED_FIELDS = [
  'description',
  'itemType',
  'itemTypeDegree',
  'discountApplicable',
  'thresholdCount',
  'scheme',
] as const;

export const NO_OFFER: Offer = {
  kind: 'none',
  payFor: '',
  free: '',
  percent: '',
  extraDiscount: '',
};

export function emptyExtras(): LineExtras {
  return { buy: { ...NO_OFFER }, sell: { ...NO_OFFER }, rates: [], defaultRate: '', reminders: [] };
}

function number(text: string): number | undefined {
  const cleaned = text.replace(/[,\s%₹]/g, '');
  if (cleaned === '') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

export function offerIsSet(offer: Offer): boolean {
  return offer.kind !== 'none' || offer.extraDiscount.trim() !== '';
}

/** Nothing is set: the line needs no `extras` at all. */
export function extrasEmpty(extras: LineExtras | undefined): boolean {
  if (!extras) return true;
  return (
    !offerIsSet(extras.buy) &&
    !offerIsSet(extras.sell) &&
    extras.rates.length === 0 &&
    extras.reminders.length === 0
  );
}

export type OfferProblem =
  | 'offer.payForWhole'
  | 'offer.freeWhole'
  | 'offer.freeNeeded'
  | 'offer.percentRange'
  | 'offer.discountRange';

const whole = (n: number | undefined) => n !== undefined && Number.isInteger(n) && n >= 0;

/** What is wrong with an offer, by field. `side` sets the percentage range the server takes. */
export function offerProblems(
  offer: Offer,
  side: 'buy' | 'sell',
): Partial<Record<'payFor' | 'free' | 'percent' | 'extraDiscount', OfferProblem>> {
  const out: Partial<Record<'payFor' | 'free' | 'percent' | 'extraDiscount', OfferProblem>> = {};
  if (offer.kind === 'free') {
    const payFor = number(offer.payFor);
    const free = number(offer.free);
    if (!whole(payFor)) out.payFor = 'offer.payForWhole';
    if (!whole(free)) out.free = 'offer.freeWhole';
    else if (free === 0) out.free = 'offer.freeNeeded';
  }
  if (offer.kind === 'percent') {
    const percent = number(offer.percent);
    const min = side === 'sell' ? -100 : 0;
    if (percent === undefined || percent < min || percent > 100 || percent === 0)
      out.percent = 'offer.percentRange';
  }
  if (offer.extraDiscount.trim() !== '') {
    const discount = number(offer.extraDiscount);
    if (discount === undefined || discount < 0 || discount > 100)
      out.extraDiscount = 'offer.discountRange';
  }
  return out;
}

export type RateProblem = 'rate.nameNeeded' | 'rate.priceNeeded' | 'rate.nameTwice';

/** What is wrong with each rate row (same order; undefined = fine). */
export function rateProblems(rates: readonly RateTier[]): Array<RateProblem | undefined> {
  const seen = new Set<string>();
  return rates.map((rate) => {
    const name = rate.name.trim();
    if (name === '') return 'rate.nameNeeded';
    const price = number(rate.price);
    if (price === undefined || price < 0) return 'rate.priceNeeded';
    const key = name.toLowerCase();
    if (seen.has(key)) return 'rate.nameTwice';
    seen.add(key);
    return undefined;
  });
}

function day(text: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00Z` : text;
}

/** The request fields for a line's extras; nothing for an offer that is not complete. */
export function extrasToItem(
  extras: LineExtras | undefined,
  options: { pricing: PricingStyle; reminders: boolean; expiryDay?: string },
): StockItemExtras {
  if (!extras) return {};
  const out: StockItemExtras = {};
  const buyOk = Object.keys(offerProblems(extras.buy, 'buy')).length === 0;
  if (buyOk) {
    if (extras.buy.kind === 'free') {
      out.purchaseSchemeType = 'FIXED_UNITS';
      out.purchaseSchemePayFor = number(extras.buy.payFor) ?? 0;
      out.purchaseSchemeFree = number(extras.buy.free) ?? 0;
    } else if (extras.buy.kind === 'percent') {
      out.purchaseSchemeType = 'PERCENTAGE';
      out.purchaseSchemePercentage = number(extras.buy.percent);
    }
    const discount = number(extras.buy.extraDiscount);
    if (discount !== undefined) out.purchaseAdditionalDiscount = discount;
  }
  const sellOk = Object.keys(offerProblems(extras.sell, 'sell')).length === 0;
  if (sellOk) {
    if (extras.sell.kind === 'free') {
      out.schemeType = 'FIXED_UNITS';
      out.schemePayFor = number(extras.sell.payFor) ?? 0;
      out.schemeFree = number(extras.sell.free) ?? 0;
    } else if (extras.sell.kind === 'percent') {
      out.schemeType = 'PERCENTAGE';
      out.schemePercentage = number(extras.sell.percent);
    }
    const discount = number(extras.sell.extraDiscount);
    if (discount !== undefined) out.saleAdditionalDiscount = discount;
  }
  if (options.pricing === 'full') {
    const problems = rateProblems(extras.rates);
    const rates = extras.rates
      .filter((_, i) => problems[i] === undefined)
      .map((r) => ({ name: r.name.trim(), price: number(r.price) ?? 0 }));
    if (rates.length > 0) {
      out.rates = rates;
      const chosen = extras.defaultRate.trim();
      if (chosen && rates.some((r) => r.name === chosen)) out.defaultRate = chosen;
    }
  }
  if (options.reminders) {
    const reminders = extras.reminders
      .filter((r) => r.day.trim() !== '')
      .map((r) => {
        const at = day(r.day);
        const note = r.note.trim();
        return {
          reminderAt: at,
          endDate: options.expiryDay?.trim() ? day(options.expiryDay.trim()) : at,
          ...(note ? { notes: note } : {}),
        };
      });
    if (reminders.length > 0) out.customReminders = reminders;
  }
  return out;
}

function text(value: number | null | undefined): string {
  return value === undefined || value === null ? '' : String(value);
}

function offerFrom(
  type: string | null | undefined,
  payFor: number | null | undefined,
  free: number | null | undefined,
  percent: number | null | undefined,
  discount: number | null | undefined,
): Offer {
  const offer: Offer = { ...NO_OFFER, extraDiscount: discount ? text(discount) : '' };
  if (type === 'PERCENTAGE' && percent)
    return { ...offer, kind: 'percent', percent: text(percent) };
  if ((payFor ?? 0) > 0 || (free ?? 0) > 0)
    return { ...offer, kind: 'free', payFor: text(payFor ?? 0), free: text(free ?? 0) };
  return offer;
}

/** A request item's (an estimate line's) extras as typed text; undefined when it has none. */
export function extrasFromItem(item: StockItemExtras): LineExtras | undefined {
  const extras: LineExtras = {
    buy: offerFrom(
      item.purchaseSchemeType,
      item.purchaseSchemePayFor,
      item.purchaseSchemeFree,
      item.purchaseSchemePercentage,
      item.purchaseAdditionalDiscount,
    ),
    sell: offerFrom(
      item.schemeType,
      item.schemePayFor,
      item.schemeFree,
      item.schemePercentage,
      item.saleAdditionalDiscount,
    ),
    rates: (item.rates ?? [])
      .filter((r) => r && typeof r.name === 'string' && r.name.trim() !== '')
      .map((r) => ({ name: r.name, price: text(r.price) })),
    defaultRate: item.defaultRate ?? '',
    reminders: [],
  };
  return extrasEmpty(extras) ? undefined : extras;
}
