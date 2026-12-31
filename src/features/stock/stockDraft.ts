/**
 * A stock entry being typed on the phone: the vendor, the bill header and its lines, held as the
 * text the user typed so nothing is lost while a field is half filled. This module turns it into
 * the requests inventory-api takes (preview-totals, `POST /inventory/bulk`, an entry estimate) and
 * back, and lists what is still missing. Pure.
 *
 * Facts it follows (checked against inventory-api and the web Product Entry, Dec 2026):
 * - Every save is `POST /inventory/bulk` with a vendor; no bill number (`invoiceNo: ''`) makes the
 *   server create an `AUTO-…` bill, like the web.
 * - The totals come from preview-totals and are sent back as they are; the server stores them.
 * - `paidAmount` is always sent (see `vendorPaymentFields`).
 * - A line's `businessType` is the vertical upper-cased; extension fields (a pharmacy's batch and
 *   expiry, a cafe's unit) go in `verticalFields`, dates as `yyyy-MM-ddT00:00:00Z`.
 * - GST is entered as one rate and sent as equal CGST and SGST halves (`"9"` + `"9"` for 18 %).
 */
import {
  fieldValue,
  isTopLevel,
  purchaseDateOk,
  roundMoney,
  sanitizeHsn,
  stockItemProblems,
  vendorPaymentFields,
  type PackagingUnit,
  type PricingStyle,
  type SchemaField,
  type StockItemProblem,
  type StockItemRequest,
  type VendorPayment,
} from '@stockkart/shop-rules';

import {
  extrasFromItem,
  extrasToItem,
  CARRIED_FIELDS,
  type LineExtras,
  type StockItemExtras,
} from './lineExtras';
import type {
  BulkStockRequest,
  ChargeGst,
  EntryEstimate,
  LastInventory,
  ParsedBill,
  ProductSuggestion,
  PurchasePreview,
  PurchasePreviewLine,
  PurchasePreviewRequest,
  TaxTreatment,
  UpsertEntryEstimate,
  Vendor,
} from '../../api/contracts';

/** One line as typed. Numbers stay text until they are sent. */
export interface DraftLine {
  /** A local id for lists and editing; never sent. */
  key: string;
  productId?: string;
  name: string;
  barcode: string;
  companyName: string;
  location: string;
  count: string;
  baseUnit: string;
  unitsPerPack: string;
  cost: string;
  selling: string;
  ptr: string;
  mrp: string;
  hsn: string;
  /** The total GST rate, e.g. `"18"`; empty = not chosen. */
  gstRate: string;
  /** Vertical fields by key, as typed (dates `yyyy-MM-dd`). */
  vertical: Record<string, string>;
  /** Offers, other rates and reminders (`lineExtras.ts`); absent on a line that has none. */
  extras?: LineExtras;
  /**
   * Fields of an estimate line the phone has no control for (description, item type, …): sent
   * back as they came, so editing on the phone never drops what the computer set.
   */
  carry?: Record<string, unknown>;
}

export type DraftMode = 'bill' | 'estimate';

export interface StockDraft {
  mode: DraftMode;
  /** The entry estimate this draft edits (estimate mode) or turns into a bill (bill mode). */
  estimateId: string | null;
  estimateNo: string | null;
  /** The estimate is still open on the server (it can be saved again before it becomes a bill). */
  estimateOpen?: boolean;
  vendor: Vendor | null;
  invoiceNo: string;
  /** `yyyy-MM-dd`. */
  invoiceDate: string;
  taxTreatment: TaxTreatment | null;
  shipping: string;
  shippingGst: ChargeGst | null;
  other: string;
  otherGst: ChargeGst | null;
  discount: string;
  roundOff: string;
  /** Estimate only: false = an estimate without GST (BASIC lines). A bill always has GST. */
  withGst: boolean;
  lines: DraftLine[];
  payment: VendorPayment;
  partPaid: string;
  /** The user confirmed a tax-treatment conflict the preview reported. */
  confirmConflict: boolean;
}

export interface DraftContext {
  pricing: PricingStyle;
  fields: readonly SchemaField[];
  units: readonly PackagingUnit[];
  /** `GROCERY`, `MEDICAL`, … */
  businessType: string;
  /** `yyyy-MM-dd`. */
  today: string;
}

let nextKey = 0;
/** A fresh local line id. */
export function lineKey(): string {
  nextKey += 1;
  return `l${Date.now().toString(36)}${nextKey}`;
}

/** The default base unit for a new line. */
export const DEFAULT_UNIT = 'PCS';

export function emptyLine(fields: readonly SchemaField[] = []): DraftLine {
  const vertical: Record<string, string> = {};
  for (const field of fields) {
    // The cafe's "sell as it is" starts at no, as on the web.
    if (field.storage === 'extension' && (field.apiKey || field.key) === 'sellDirect')
      vertical.sellDirect = 'no';
  }
  return {
    key: lineKey(),
    name: '',
    barcode: '',
    companyName: '',
    location: '',
    count: '',
    baseUnit: DEFAULT_UNIT,
    unitsPerPack: '',
    cost: '',
    selling: '',
    ptr: '',
    mrp: '',
    hsn: '',
    gstRate: '',
    vertical,
  };
}

export function emptyDraft(mode: DraftMode, today: string): StockDraft {
  return {
    mode,
    estimateId: null,
    estimateNo: null,
    vendor: null,
    invoiceNo: '',
    invoiceDate: today,
    taxTreatment: null,
    shipping: '',
    shippingGst: null,
    other: '',
    otherGst: null,
    discount: '',
    roundOff: '',
    withGst: mode === 'bill',
    lines: [],
    payment: 'CASH',
    partPaid: '',
    confirmConflict: false,
  };
}

/** A typed number, or undefined when blank or not a number. */
export function num(text: string | null | undefined): number | undefined {
  const cleaned = (text ?? '').replace(/[,\s₹]/g, '');
  if (cleaned === '') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

/** `"18"` → `"9"` (each of CGST and SGST); empty stays empty. */
export function halfRate(rate: string): string {
  const n = num(rate);
  if (n === undefined) return '';
  return String(Math.round((n / 2) * 1000) / 1000);
}

/** CGST + SGST strings → the total rate text (`"9"`, `"9"` → `"18"`); empty when unknown. */
export function totalRate(
  cgst: string | null | undefined,
  sgst: string | null | undefined,
): string {
  const c = num(String(cgst ?? '').replace('%', ''));
  const s = num(String(sgst ?? '').replace('%', ''));
  if (c === undefined && s === undefined) return '';
  return String(Math.round(((c ?? 0) + (s ?? 0)) * 1000) / 1000);
}

/** `yyyy-MM-dd` → `yyyy-MM-ddT00:00:00Z`; other text as it is. */
export function isoDay(day: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T00:00:00Z` : day;
}

function vertKey(field: SchemaField): string {
  return field.apiKey || field.key;
}

/** A vertical field's typed text in the shape the server takes. */
function verticalValue(field: SchemaField, text: string): unknown {
  if (field.type === 'number' || field.type === 'money') return num(text);
  if (field.type === 'date') return isoDay(text);
  if (field.type === 'boolean' || vertKey(field) === 'sellDirect')
    return text === 'yes' || text === 'true';
  return text;
}

/** The request item for one line. */
export function lineToItem(
  line: DraftLine,
  ctx: Pick<DraftContext, 'pricing' | 'fields' | 'businessType'>,
  options: { basic?: boolean; purchaseDate?: string; reminders?: boolean } = {},
): StockItemRequest & StockItemExtras {
  const basic = options.basic === true;
  const item: StockItemRequest & StockItemExtras = {
    ...(line.carry ?? {}),
    name: line.name.trim(),
    count: num(line.count) ?? 0,
    businessType: ctx.businessType,
  };
  if (line.productId) item.productId = line.productId;
  if (line.barcode.trim()) item.barcode = line.barcode.trim();
  if (line.companyName.trim()) item.companyName = line.companyName.trim();
  if (line.location.trim()) item.location = line.location.trim();
  if (line.baseUnit.trim()) item.baseUnit = line.baseUnit.trim().toUpperCase();
  const pack = num(line.unitsPerPack);
  if (pack !== undefined && pack > 1) item.unitsPerPack = pack;

  const cost = num(line.cost);
  if (ctx.pricing === 'retail') {
    // The web's compact form: Rate (cost) and Selling; PTR 0; MRP when typed.
    item.costPrice = cost;
    item.sellingPrice = num(line.selling);
    item.priceToRetail = 0;
    item.maximumRetailPrice = num(line.mrp) ?? 0;
  } else if (ctx.pricing === 'simple') {
    item.costPrice = cost;
    const selling = num(line.selling);
    if (selling !== undefined && selling > 0) item.sellingPrice = selling;
  } else {
    item.costPrice = cost;
    item.priceToRetail = num(line.ptr);
    item.maximumRetailPrice = num(line.mrp);
  }

  if (basic) {
    item.billingMode = 'BASIC';
  } else {
    item.billingMode = 'REGULAR';
    const hsn = sanitizeHsn(line.hsn);
    item.hsn = hsn || null;
    const half = halfRate(line.gstRate);
    if (half !== '') {
      item.sgst = half;
      item.cgst = half;
    }
  }

  const vertical: Record<string, unknown> = {};
  for (const field of ctx.fields) {
    const key = vertKey(field);
    if (key === 'companyName') continue;
    const text = (line.vertical[key] ?? '').trim();
    if (text === '') continue;
    const value = verticalValue(field, text);
    if (field.storage === 'extension') vertical[key] = value;
    else if (isTopLevel(field)) (item as unknown as Record<string, unknown>)[key] = value;
  }
  if (Object.keys(vertical).length > 0) item.verticalFields = vertical;
  if (options.purchaseDate) item.purchaseDate = isoDay(options.purchaseDate);
  Object.assign(
    item,
    extrasToItem(line.extras, {
      pricing: ctx.pricing,
      reminders: options.reminders === true,
      expiryDay: line.vertical.expiryDate,
    }),
  );
  return item;
}

/** What is wrong with a line, as shop-rules codes (empty when it can be sent). */
export function lineProblems(
  line: DraftLine,
  ctx: DraftContext,
  basic = false,
): StockItemProblem[] {
  const item = lineToItem(line, ctx, { basic });
  // A typed sellDirect "no" is a value, not a blank; shop-rules sees the boolean.
  return stockItemProblems(item, {
    pricing: ctx.pricing,
    units: ctx.units,
    fields: ctx.fields.map((f) => (vertKey(f) === 'sellDirect' ? { ...f, required: false } : f)),
    today: ctx.today,
  });
}

/** A line is ready for the preview: it has a name and a positive count (other gaps the preview tolerates). */
export function previewable(line: DraftLine): boolean {
  return line.name.trim() !== '' && (num(line.count) ?? 0) > 0;
}

function chargeFields(draft: StockDraft) {
  const shipping = num(draft.shipping);
  const other = num(draft.other);
  const discount = num(draft.discount);
  const roundOff = num(draft.roundOff);
  return {
    ...(shipping !== undefined ? { shippingCharge: shipping } : {}),
    ...(other !== undefined ? { otherCharges: other } : {}),
    ...(discount !== undefined ? { overallDiscount: discount } : {}),
    ...(roundOff !== undefined ? { roundOff } : {}),
    ...(draft.shippingGst && shipping ? { shippingGst: draft.shippingGst } : {}),
    ...(draft.otherGst && other ? { otherChargesGst: draft.otherGst } : {}),
  };
}

function isBasic(draft: StockDraft): boolean {
  return draft.mode === 'estimate' && !draft.withGst;
}

/** The preview request, or null when no line is ready yet. */
export function draftToPreview(
  draft: StockDraft,
  ctx: DraftContext,
): PurchasePreviewRequest | null {
  const lines = draft.lines.filter(previewable);
  if (lines.length === 0) return null;
  return {
    ...(draft.vendor ? { vendorId: draft.vendor.vendorId } : {}),
    taxTreatment: draft.taxTreatment,
    items: lines.map((l) => lineToItem(l, ctx, { basic: isBasic(draft) })),
    ...chargeFields(draft),
  };
}

/** The keys of the lines the preview request carries, in the order they are sent. */
export function previewLineKeys(draft: StockDraft): string[] {
  return draft.lines.filter(previewable).map((l) => l.key);
}

/**
 * The server's amount and GST for each line, by line key. `keys` are the lines the answered
 * preview request carried ({@link previewLineKeys} at the time it was asked); nothing is returned
 * when the server sent no per-line amounts or a different number of them, so an amount is never
 * shown against the wrong product.
 */
export function lineAmounts(
  keys: readonly string[],
  preview: PurchasePreview | null,
): Record<string, PurchasePreviewLine> {
  const lines = preview?.lines;
  if (!lines || lines.length !== keys.length) return {};
  const out: Record<string, PurchasePreviewLine> = {};
  keys.forEach((key, i) => {
    out[key] = lines[i];
  });
  return out;
}

/**
 * The preview request for one line alone (its amount on the product screen): the entry's vendor
 * and GST choice, no charges. Null until the line has a name and a quantity.
 */
export function linePreviewRequest(
  draft: StockDraft,
  line: DraftLine,
  ctx: DraftContext,
): PurchasePreviewRequest | null {
  return draftToPreview(
    { ...draft, lines: [line], shipping: '', other: '', discount: '', roundOff: '' },
    ctx,
  );
}

/** Nothing has been typed or picked on the line: it is still as `emptyLine` made it. */
export function isBlankLine(line: DraftLine, fields: readonly SchemaField[] = []): boolean {
  if (line.productId) return false;
  const blank = emptyLine(fields);
  const text: Array<keyof DraftLine> = [
    'name',
    'barcode',
    'companyName',
    'location',
    'count',
    'unitsPerPack',
    'cost',
    'selling',
    'ptr',
    'mrp',
    'hsn',
    'gstRate',
  ];
  if (text.some((k) => String(line[k] ?? '').trim() !== '')) return false;
  return Object.keys(line.vertical).every(
    (k) => (line.vertical[k] ?? '').trim() === (blank.vertical[k] ?? ''),
  );
}

/** A line taken off the entry, with where it was, so it can be put back (Undo). */
export interface RemovedLine {
  line: DraftLine;
  index: number;
}

export function removeLine(
  draft: StockDraft,
  key: string,
): { draft: StockDraft; removed: RemovedLine | null } {
  const index = draft.lines.findIndex((l) => l.key === key);
  if (index < 0) return { draft, removed: null };
  return {
    draft: { ...draft, lines: draft.lines.filter((l) => l.key !== key) },
    removed: { line: draft.lines[index], index },
  };
}

/** Puts a removed line back where it was (at the end when the entry got shorter meanwhile). */
export function restoreLine(draft: StockDraft, removed: RemovedLine): StockDraft {
  if (draft.lines.some((l) => l.key === removed.line.key)) return draft;
  const lines = [...draft.lines];
  lines.splice(Math.min(removed.index, lines.length), 0, removed.line);
  return { ...draft, lines };
}

/** The fields the product screen always shows; a problem on any other field is under "More details". */
const MAIN_FIELDS = new Set([
  'name',
  'count',
  'costPrice',
  'sellingPrice',
  'priceToRetail',
  'sgst',
]);

/** The problems whose field sits under "More details" on the product screen. */
export function problemsInMore(
  problems: readonly StockItemProblem[],
  pricing: PricingStyle,
): StockItemProblem[] {
  return problems.filter((p) => {
    if (p.field === 'baseUnit') return p.code !== 'packaging.unitMissing';
    if (p.field === 'maximumRetailPrice') return pricing !== 'full';
    return !MAIN_FIELDS.has(p.field);
  });
}

export type DraftProblem =
  | { code: 'draft.vendorRequired' }
  | { code: 'draft.noLines' }
  | { code: 'draft.dateWindow' }
  | { code: 'draft.headerWithoutInvoice' }
  | { code: 'draft.chargeNegative' }
  | { code: 'draft.previewMissing' }
  | { code: 'draft.confirmConflict' }
  | { code: 'payment.partAmount' }
  | { code: 'payment.partTooMuch' }
  | { code: 'draft.lineProblems'; lines: Array<{ key: string; problems: StockItemProblem[] }> };

/** Problems with the whole entry before it can be saved as stock. */
export function draftProblems(
  draft: StockDraft,
  ctx: DraftContext,
  preview: PurchasePreview | null,
): DraftProblem[] {
  const out: DraftProblem[] = [];
  if (!draft.vendor) out.push({ code: 'draft.vendorRequired' });
  if (draft.lines.length === 0) out.push({ code: 'draft.noLines' });
  if (!purchaseDateOk(draft.invoiceDate, ctx.today)) out.push({ code: 'draft.dateWindow' });
  const typedHeader = [draft.shipping, draft.other, draft.discount, draft.roundOff].some(
    (t) => t.trim() !== '',
  );
  if (typedHeader && draft.invoiceNo.trim() === '')
    out.push({ code: 'draft.headerWithoutInvoice' });
  if ([draft.shipping, draft.other, draft.discount].some((t) => (num(t) ?? 0) < 0))
    out.push({ code: 'draft.chargeNegative' });
  const lines = draft.lines
    .map((l) => ({ key: l.key, problems: lineProblems(l, ctx, isBasic(draft)) }))
    .filter((l) => l.problems.length > 0);
  if (lines.length > 0) out.push({ code: 'draft.lineProblems', lines });
  if (draft.lines.length > 0 && !preview) out.push({ code: 'draft.previewMissing' });
  if (preview?.taxTreatmentConflict && !draft.confirmConflict)
    out.push({ code: 'draft.confirmConflict' });
  if (preview && draft.mode === 'bill') {
    const pay = vendorPaymentFields(draft.payment, preview.invoiceTotal, num(draft.partPaid));
    if (typeof pay === 'string') out.push({ code: pay });
  }
  return out;
}

/** The stock-in request, once `draftProblems` is empty. */
export function draftToBulk(
  draft: StockDraft,
  ctx: DraftContext,
  preview: PurchasePreview,
): BulkStockRequest {
  if (!draft.vendor) throw new Error('vendor required');
  const pay = vendorPaymentFields(draft.payment, preview.invoiceTotal, num(draft.partPaid));
  if (typeof pay === 'string') throw new Error(pay);
  return {
    vendorId: draft.vendor.vendorId,
    vendorPurchaseInvoice: {
      invoiceNo: draft.invoiceNo.trim(),
      invoiceDate: isoDay(draft.invoiceDate),
      lineSubTotal: roundMoney(preview.lineSubTotal),
      taxTotal: roundMoney(preview.taxTotal),
      invoiceTotal: roundMoney(preview.invoiceTotal),
      ...chargeFields(draft),
      ...(draft.taxTreatment ? { taxTreatment: draft.taxTreatment } : {}),
      ...(preview.taxTreatmentConflict ? { confirmTaxTreatment: draft.confirmConflict } : {}),
      ...pay,
    },
    items: draft.lines.map((l) =>
      lineToItem(l, ctx, { purchaseDate: draft.invoiceDate, reminders: true }),
    ),
  };
}

/** The estimate body (save or create). Lines go as they are; the server checks them on lock. */
export function draftToEstimate(
  draft: StockDraft,
  ctx: DraftContext,
  preview: PurchasePreview | null,
): UpsertEntryEstimate {
  return {
    ...(draft.vendor ? { vendorId: draft.vendor.vendorId } : {}),
    ...(draft.invoiceNo.trim() ? { vendorInvoiceNo: draft.invoiceNo.trim() } : {}),
    vendorInvoiceDate: isoDay(draft.invoiceDate),
    ...(preview
      ? {
          lineSubTotal: roundMoney(preview.lineSubTotal),
          taxTotal: roundMoney(preview.taxTotal),
          invoiceTotal: roundMoney(preview.invoiceTotal),
        }
      : {}),
    lines: draft.lines.map((l) => lineToItem(l, ctx, { basic: isBasic(draft) })),
  };
}

/** A request item (an estimate line, a scanned row) back into a typed line. */
export function itemToLine(
  item: Partial<StockItemRequest> & {
    unitConversions?: { factor?: number | null } | null;
    sellingPrice?: number;
  },
  ctx: Pick<DraftContext, 'fields' | 'pricing'>,
): DraftLine {
  const line = emptyLine(ctx.fields);
  const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  const pack = item.unitsPerPack ?? item.unitConversions?.factor ?? null;
  const vertical: Record<string, string> = { ...line.vertical };
  for (const field of ctx.fields) {
    const key = vertKey(field);
    if (key === 'companyName') continue;
    const value =
      fieldValue(item as StockItemRequest, field) ?? (item as Record<string, unknown>)[key];
    if (value === undefined || value === null || value === '') continue;
    if (field.type === 'date') vertical[key] = String(value).slice(0, 10);
    else if (typeof value === 'boolean') vertical[key] = value ? 'yes' : 'no';
    else vertical[key] = String(value);
  }
  const mrp = item.maximumRetailPrice;
  const extras = extrasFromItem(item as StockItemExtras);
  const carry: Record<string, unknown> = {};
  for (const key of CARRIED_FIELDS) {
    const value = (item as Record<string, unknown>)[key];
    if (value !== undefined && value !== null && value !== '') carry[key] = value;
  }
  return {
    ...line,
    ...(extras ? { extras } : {}),
    ...(Object.keys(carry).length > 0 ? { carry } : {}),
    productId: item.productId,
    name: text(item.name),
    barcode: text(item.barcode),
    companyName: text(item.companyName),
    location: text(item.location),
    count: item.count ? String(item.count) : '',
    baseUnit: item.baseUnit ? item.baseUnit.toUpperCase() : line.baseUnit,
    unitsPerPack: pack && pack > 1 ? String(pack) : '',
    cost: item.costPrice ? String(item.costPrice) : '',
    // A scanned retail row has no selling price: the web takes MRP, then PTR.
    selling: item.sellingPrice
      ? String(item.sellingPrice)
      : ctx.pricing === 'retail'
      ? text(mrp || item.priceToRetail || '')
      : '',
    ptr: item.priceToRetail ? String(item.priceToRetail) : '',
    mrp: mrp ? String(mrp) : '',
    hsn: sanitizeHsn(text(item.hsn)),
    gstRate: totalRate(item.cgst, item.sgst),
    vertical,
  };
}

/** Scanned bill rows as new lines (added after the lines already there, never replacing them). */
export function parsedToLines(
  parsed: ParsedBill,
  ctx: Pick<DraftContext, 'fields' | 'pricing'>,
): DraftLine[] {
  return (parsed.items ?? [])
    .filter((row) => (row.name ?? '').trim() !== '')
    .map((row) => itemToLine(row, ctx));
}

/** An estimate loaded from the server as a draft. */
export function estimateToDraft(
  estimate: EntryEstimate,
  vendor: Vendor | null,
  mode: DraftMode,
  ctx: Pick<DraftContext, 'fields' | 'pricing'> & { today: string },
): StockDraft {
  const lines = (estimate.lines ?? []).map((l) => itemToLine(l, ctx));
  const taxed = (estimate.lines ?? []).some(
    (l) => l.billingMode === 'REGULAR' || (l.sgst ?? '') !== '' || (l.cgst ?? '') !== '',
  );
  return {
    ...emptyDraft(mode, ctx.today),
    estimateId: estimate.id,
    estimateNo: estimate.estimateNo,
    estimateOpen: estimate.state === 'OPEN',
    vendor,
    invoiceNo: estimate.vendorInvoiceNo ?? '',
    invoiceDate: (estimate.vendorInvoiceDate ?? '').slice(0, 10) || ctx.today,
    withGst: mode === 'bill' || taxed,
    lines,
  };
}

/** What a catalog pick fills on a line (the web's suggestion prefill). */
export function suggestionPatch(s: ProductSuggestion): Partial<DraftLine> {
  const factor = s.unitConversions?.factor ?? null;
  return {
    productId: s.id,
    name: s.name,
    barcode: s.barcode ?? '',
    companyName: s.companyName ?? '',
    hsn: sanitizeHsn(s.hsn ?? ''),
    ...(s.baseUnit ? { baseUnit: s.baseUnit.toUpperCase() } : {}),
    unitsPerPack: factor && factor > 1 ? String(factor) : '',
  };
}

/**
 * What the product's last batch fills (the web's `mapLastInventoryToRegistrationPatch`) where the
 * line is still empty: location, prices, GST, HSN, unit. Not the count, batch or expiry: those
 * belong to the new delivery.
 */
export function lastInventoryPatch(
  last: LastInventory | null,
  line: DraftLine,
): Partial<DraftLine> {
  if (!last) return {};
  const pick = (value: number | null | undefined, current: string) =>
    current.trim() !== '' ? current : value ? String(value) : '';
  const factor = last.unitsPerPack ?? last.unitConversions?.factor ?? null;
  return {
    location: line.location || (last.location ?? ''),
    cost: pick(last.costPrice, line.cost),
    selling: pick(last.sellingPrice ?? last.priceToRetail, line.selling),
    ptr: pick(last.priceToRetail, line.ptr),
    mrp: pick(last.maximumRetailPrice, line.mrp),
    gstRate: line.gstRate || totalRate(last.cgst, last.sgst),
    hsn: line.hsn || sanitizeHsn(last.hsn ?? ''),
    ...(last.baseUnit && !line.productId ? { baseUnit: last.baseUnit.toUpperCase() } : {}),
    ...(factor && factor > 1 && !line.unitsPerPack ? { unitsPerPack: String(factor) } : {}),
  };
}
