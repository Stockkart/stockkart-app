/**
 * The checks one stock line must pass before inventory-api takes it in `POST /inventory/bulk`
 * (mirrors `InventoryValidator`, the pricing policies and the schema validator, plus the web
 * Product Entry's stricter client rules where the web has them). Works on the request shape both
 * apps send, and returns codes.
 */
import { hsnShapeOk } from './hsn';
import { findUnit, packagingProblem, type PackagingUnit, type PackagingProblem } from './packaging';

/** How a shop enters prices (`GET /shops/me/capabilities` features). */
export type PricingStyle =
  /** `retailPricing`: cost ("Rate") and selling price. */
  | 'retail'
  /** `simplePricing` (cafe): cost only; no MRP, PTR or selling. */
  | 'simple'
  /** Otherwise: PTS (cost), PTR and MRP. */
  | 'full';

/** The fields of `CreateInventoryItemRequest` the shop app sends. */
export interface StockItemRequest {
  productId?: string;
  barcode?: string;
  name: string;
  companyName?: string;
  description?: string;
  location?: string;
  count: number;
  baseUnit?: string;
  unitsPerPack?: number;
  costPrice?: number;
  priceToRetail?: number;
  maximumRetailPrice?: number;
  sellingPrice?: number;
  hsn?: string | null;
  sgst?: string;
  cgst?: string;
  billingMode?: 'REGULAR' | 'BASIC';
  businessType?: string;
  purchaseDate?: string;
  expiryDate?: string;
  batchNo?: string;
  itemType?: string;
  itemTypeDegree?: number;
  verticalFields?: Record<string, unknown>;
}

/** A field of the shop's vertical schema (`GET /shops/me/schema`, `VerticalSchemaField`). */
export interface SchemaField {
  key: string;
  apiKey?: string | null;
  label?: string | null;
  type: 'string' | 'number' | 'date' | 'enum' | 'money' | 'boolean' | string;
  required?: boolean;
  storage?: 'core' | 'extension' | string;
  showIn?: string[] | null;
  values?: string[] | null;
  validation?: {
    min?: number | null;
    max?: number | null;
    minLength?: number | null;
    maxLength?: number | null;
    pattern?: string | null;
    notPastOnCreate?: boolean | null;
  } | null;
}

export type StockItemProblemCode =
  | 'item.nameRequired'
  | 'item.countPositive'
  | 'item.countWhole'
  | 'item.costPositive'
  | 'item.sellingPositive'
  | 'item.ptrPositive'
  | 'item.mrpPositive'
  | 'item.priceNegative'
  | 'item.gstRequired'
  | 'item.gstRange'
  | 'item.basicNoGst'
  | 'item.hsnRequired'
  | 'item.hsnShape'
  | 'item.fieldRequired'
  | 'item.fieldTooLong'
  | 'item.fieldPattern'
  | 'item.fieldMin'
  | 'item.fieldMax'
  | 'item.datePast'
  | PackagingProblem;

export interface StockItemProblem {
  code: StockItemProblemCode;
  /** The request field (or vertical field key) it is about. */
  field: string;
}

export interface StockItemContext {
  pricing: PricingStyle;
  units: readonly PackagingUnit[];
  /** The schema's inventory fields shown at registration. */
  fields: readonly SchemaField[];
  /** `yyyy-MM-dd` today, for "not in the past". */
  today: string;
}

const CORE_TOP_LEVEL = new Set([
  'name',
  'companyName',
  'itemType',
  'itemTypeDegree',
  'batchNo',
  'expiryDate',
  'hsn',
  'baseUnit',
  'location',
  'description',
]);

function isBlank(value: unknown): boolean {
  return (
    value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
  );
}

function gstNumber(value: string | undefined): number | null {
  if (isBlank(value)) return null;
  const n = Number(String(value).replace('%', '').trim());
  return Number.isFinite(n) ? n : NaN;
}

/** The value a schema field has on the item: `verticalFields[key]` for extension storage, else the top-level field. */
export function fieldValue(item: StockItemRequest, field: SchemaField): unknown {
  const key = field.apiKey || field.key;
  if (field.storage === 'extension') return item.verticalFields?.[key];
  return (item as unknown as Record<string, unknown>)[key];
}

export function stockItemProblems(
  item: StockItemRequest,
  ctx: StockItemContext,
): StockItemProblem[] {
  const out: StockItemProblem[] = [];
  const add = (code: StockItemProblemCode, field: string) => out.push({ code, field });

  if (isBlank(item.name)) add('item.nameRequired', 'name');
  if (!Number.isFinite(item.count) || item.count <= 0) add('item.countPositive', 'count');
  else if (!Number.isInteger(item.count)) add('item.countWhole', 'count');

  const cost = item.costPrice ?? 0;
  for (const [field, value] of [
    ['costPrice', item.costPrice],
    ['priceToRetail', item.priceToRetail],
    ['maximumRetailPrice', item.maximumRetailPrice],
    ['sellingPrice', item.sellingPrice],
  ] as const) {
    if (typeof value === 'number' && value < 0) add('item.priceNegative', field);
  }
  if (ctx.pricing === 'retail') {
    if (!(cost > 0)) add('item.costPositive', 'costPrice');
    if (!((item.sellingPrice ?? 0) > 0)) add('item.sellingPositive', 'sellingPrice');
  } else if (ctx.pricing === 'simple') {
    if (!(cost > 0)) add('item.costPositive', 'costPrice');
  } else {
    if (!(cost > 0)) add('item.costPositive', 'costPrice');
    if (!((item.priceToRetail ?? 0) > 0)) add('item.ptrPositive', 'priceToRetail');
    if (!((item.maximumRetailPrice ?? 0) > 0)) add('item.mrpPositive', 'maximumRetailPrice');
  }

  const basic = item.billingMode === 'BASIC';
  const sgst = gstNumber(item.sgst);
  const cgst = gstNumber(item.cgst);
  if (basic) {
    if (sgst !== null || cgst !== null) add('item.basicNoGst', 'sgst');
  } else {
    if (sgst === null || cgst === null) add('item.gstRequired', 'sgst');
    else if (!(sgst >= 0 && sgst <= 100 && cgst >= 0 && cgst <= 100)) add('item.gstRange', 'sgst');
    const hsn = (item.hsn ?? '').trim();
    if (hsn === '') add('item.hsnRequired', 'hsn');
    else if (!hsnShapeOk(hsn)) add('item.hsnShape', 'hsn');
  }

  const pack = packagingProblem(
    findUnit(ctx.units, item.baseUnit) ??
      (isBlank(item.baseUnit) ? null : plainUnit(item.baseUnit as string)),
    item.unitsPerPack,
  );
  if (pack) add(pack, 'baseUnit');

  for (const field of ctx.fields) {
    const key = field.apiKey || field.key;
    if (key === 'name') continue;
    const value = fieldValue(item, field);
    if (isBlank(value)) {
      if (field.required) add('item.fieldRequired', key);
      continue;
    }
    const v = field.validation ?? {};
    if (typeof value === 'string') {
      if (v.maxLength != null && value.length > v.maxLength) add('item.fieldTooLong', key);
      if (v.pattern && !new RegExp(v.pattern).test(value)) add('item.fieldPattern', key);
    }
    if (typeof value === 'number') {
      if (v.min != null && value < v.min) add('item.fieldMin', key);
      if (v.max != null && value > v.max) add('item.fieldMax', key);
    }
    if (field.type === 'date' && v.notPastOnCreate && String(value).slice(0, 10) < ctx.today) {
      add('item.datePast', key);
    }
  }
  return out;
}

/** An unknown unit code: accepted by the server as a plain unit with no pack rules. */
function plainUnit(code: string): PackagingUnit {
  return {
    uqc: code.toUpperCase(),
    label: code,
    sellUnitRule: 'FRACTIONAL_BASE',
    defaultPackUqc: null,
    allowsUnitsPerPack: true,
  };
}

/** Whether a schema field is entered on the registration form (the web's `registrationFieldsForBilling`). */
export function isRegistrationField(field: SchemaField): boolean {
  const shown = !field.showIn || field.showIn.includes('registration');
  if (!shown) return false;
  return (
    field.storage === 'extension' ||
    field.key === 'companyName' ||
    field.key === 'itemType' ||
    field.key === 'itemTypeDegree'
  );
}

/** True when a core field travels at the top level of the item, not in `verticalFields`. */
export function isTopLevel(field: SchemaField): boolean {
  return field.storage !== 'extension' && CORE_TOP_LEVEL.has(field.apiKey || field.key);
}
