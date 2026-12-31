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
import type { InventoryItem, PriceUpdate, ShopAccess } from '../../api/contracts';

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
