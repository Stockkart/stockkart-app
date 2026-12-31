/**
 * The GST return tables row by row (the web's `Gstr1Tab`, `Gstr2Tab`, `Gstr3bTab`): every table
 * of GSTR-1 and GSTR-2 that has rows, each row a card whose sheet lists every column the server
 * sent, and the GSTR-3B parts the summary cards left out (3.2 supplies to other states, credit
 * reversed, 5 exempt and non-GST purchases).
 *
 * One list of column names covers all the tables: a row shows the columns it has. Nothing is
 * added up; the table's own totals are the server's `summary`.
 *
 * Pure: no Expo or React Native import.
 */
import type { Gstr1Report, Gstr2Report, Gstr3bReport } from '../../api/contracts';
import type {
  GstLine,
  Gstr1Lines,
  Gstr2Lines,
  Gstr3bMore,
  GstTable,
} from '../../api/reportsContracts';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { percent, present, type Figure, type FigureGroup, type ReportItem } from './reportView';

export type LinesReturn = 'gstr1' | 'gstr2';

/** GSTR-1's tables in the web's tab order. */
export const GSTR1_TABLES: ReadonlyArray<{ key: keyof Gstr1Lines; label: StringId }> = [
  { key: 'b2b,sez,de', label: 'gst.b2b' },
  { key: 'b2cl', label: 'gst.b2cl' },
  { key: 'b2cs', label: 'gst.b2cs' },
  { key: 'cdnr', label: 'gst.cdnr' },
  { key: 'cdnur', label: 'gst.cdnur' },
  { key: 'exp', label: 'gst.exp' },
  { key: 'at', label: 'gst.at' },
  { key: 'atadj', label: 'gst.atadj' },
  { key: 'exemp', label: 'gst.exemp' },
  { key: 'hsn(b2b)', label: 'gst.hsnB2b' },
  { key: 'hsn(b2c)', label: 'gst.hsnB2c' },
  { key: 'docs', label: 'gst.docs' },
];

export const GSTR2_TABLES: ReadonlyArray<{ key: keyof Gstr2Lines; label: StringId }> = [
  { key: 'b2b', label: 'gst.fromRegistered' },
  { key: 'b2bur', label: 'gst.fromUnregistered' },
  { key: 'imps', label: 'gst.imps' },
  { key: 'impg', label: 'gst.impg' },
  { key: 'cdnr', label: 'gst.notesRegistered' },
  { key: 'cdnur', label: 'gst.notesUnregistered' },
  { key: 'at', label: 'gst.advancePaid' },
  { key: 'atadj', label: 'gst.advanceAdjusted' },
  { key: 'exemp', label: 'gst.exempPurchases' },
  { key: 'itcr', label: 'gst.itcr' },
  { key: 'hsnsum', label: 'gst.hsnSummary' },
];

function tablesOf(ret: LinesReturn): ReadonlyArray<{ key: string; label: StringId }> {
  return ret === 'gstr1' ? GSTR1_TABLES : GSTR2_TABLES;
}

/** One table of a loaded return, by its key; null when the server sent none. */
export function tableOf(report: Gstr1Report | Gstr2Report, key: string): GstTable | null {
  return (report as unknown as Record<string, GstTable | null | undefined>)[key] ?? null;
}

export interface GstTableRow {
  key: string;
  label: string;
  lines: number;
}

/** The tables that have rows this month, with how many the server sent. */
export function gstTables(ret: LinesReturn, report: Gstr1Report | Gstr2Report): GstTableRow[] {
  return tablesOf(ret)
    .map(({ key, label }) => ({
      key,
      label: t(label),
      lines: tableOf(report, key)?.lines?.length ?? 0,
    }))
    .filter((row) => row.lines > 0);
}

export function tableLabel(ret: LinesReturn, key: string): string {
  const found = tablesOf(ret).find((table) => table.key === key);
  return found ? t(found.label) : key;
}

type Kind = 'money' | 'count' | 'rate' | 'text';

/** Every column a row may have, in the order a sheet lists them. */
const COLUMNS: ReadonlyArray<{ field: string; label: StringId; kind: Kind }> = [
  { field: 'receiverName', label: 'gst.colBuyer', kind: 'text' },
  { field: 'supplierName', label: 'gst.colSupplier', kind: 'text' },
  { field: 'recipientGstin', label: 'gst.colBuyerGstin', kind: 'text' },
  { field: 'supplierGstin', label: 'gst.colSupplierGstin', kind: 'text' },
  { field: 'sezSupplierGstin', label: 'gst.colSupplierGstin', kind: 'text' },
  { field: 'natureOfDocument', label: 'gst.colDocKind', kind: 'text' },
  { field: 'description', label: 'gst.colDescription', kind: 'text' },
  { field: 'hsn', label: 'gst.colHsn', kind: 'text' },
  { field: 'invoiceNo', label: 'gst.colInvoiceNo', kind: 'text' },
  { field: 'invoiceDate', label: 'gst.colInvoiceDate', kind: 'text' },
  { field: 'invoiceValue', label: 'gst.invoiceValue', kind: 'money' },
  { field: 'noteNumber', label: 'gst.colNoteNo', kind: 'text' },
  { field: 'noteDate', label: 'gst.colNoteDate', kind: 'text' },
  { field: 'noteType', label: 'gst.colNoteType', kind: 'text' },
  { field: 'noteValue', label: 'gst.colNoteValue', kind: 'money' },
  { field: 'billOfEntryNo', label: 'gst.colEntryNo', kind: 'text' },
  { field: 'billOfEntryDate', label: 'gst.colEntryDate', kind: 'text' },
  { field: 'billOfEntryValue', label: 'gst.colEntryValue', kind: 'money' },
  { field: 'portCode', label: 'gst.colPort', kind: 'text' },
  { field: 'srNoFrom', label: 'gst.colFrom', kind: 'text' },
  { field: 'srNoTo', label: 'gst.colTo', kind: 'text' },
  { field: 'totalNumber', label: 'gst.docsTotal', kind: 'count' },
  { field: 'cancelled', label: 'gst.docsCancelled', kind: 'count' },
  { field: 'placeOfSupply', label: 'gst.colPlace', kind: 'text' },
  { field: 'type', label: 'gst.colType', kind: 'text' },
  { field: 'invoiceType', label: 'gst.colInvoiceType', kind: 'text' },
  { field: 'documentType', label: 'gst.colDocType', kind: 'text' },
  { field: 'supplyType', label: 'gst.colSupplyType', kind: 'text' },
  { field: 'noteSupplyType', label: 'gst.colSupplyType', kind: 'text' },
  { field: 'urType', label: 'gst.colUrType', kind: 'text' },
  { field: 'reverseCharge', label: 'gst.colReverseCharge', kind: 'text' },
  { field: 'preGst', label: 'gst.colPreGst', kind: 'text' },
  { field: 'reasonForIssuing', label: 'gst.colReason', kind: 'text' },
  { field: 'applicableTaxPct', label: 'gst.colApplicable', kind: 'text' },
  { field: 'uqc', label: 'gst.colUnit', kind: 'text' },
  { field: 'totalQuantity', label: 'gst.colQuantity', kind: 'count' },
  { field: 'totalValue', label: 'gst.colTotalValue', kind: 'money' },
  { field: 'rate', label: 'gst.colRate', kind: 'rate' },
  { field: 'taxableValue', label: 'gst.taxable', kind: 'money' },
  { field: 'integratedTaxAmount', label: 'gst.igst', kind: 'money' },
  { field: 'centralTaxAmount', label: 'gst.cgst', kind: 'money' },
  { field: 'stateUtTaxAmount', label: 'gst.sgst', kind: 'money' },
  { field: 'integratedTaxPaid', label: 'gst.igst', kind: 'money' },
  { field: 'centralTaxPaid', label: 'gst.cgst', kind: 'money' },
  { field: 'stateUtTaxPaid', label: 'gst.sgst', kind: 'money' },
  { field: 'cessAmount', label: 'gst.cess', kind: 'money' },
  { field: 'cessPaid', label: 'gst.cess', kind: 'money' },
  { field: 'grossAdvanceReceivedOrAdjusted', label: 'gst.colAdvance', kind: 'money' },
  { field: 'grossAdvancePaid', label: 'gst.colAdvance', kind: 'money' },
  { field: 'grossAdvanceToBeAdjusted', label: 'gst.colAdvance', kind: 'money' },
  { field: 'cessAdjusted', label: 'gst.cess', kind: 'money' },
  { field: 'compositionTaxablePerson', label: 'gst.colComposition', kind: 'money' },
  { field: 'nilRatedSupplies', label: 'gst.colNil', kind: 'money' },
  { field: 'exemptedOtherThanNilOrNonGst', label: 'gst.colExempt', kind: 'money' },
  { field: 'nonGstSupplies', label: 'gst.colNonGst', kind: 'money' },
  { field: 'itcEligibility', label: 'gst.colItcEligible', kind: 'text' },
  { field: 'toBeAddedOrReduced', label: 'gst.colAddOrReduce', kind: 'text' },
  { field: 'availedItcIntegrated', label: 'gst.colItcIgst', kind: 'money' },
  { field: 'availedItcCentral', label: 'gst.colItcCgst', kind: 'money' },
  { field: 'availedItcStateUt', label: 'gst.colItcSgst', kind: 'money' },
  { field: 'availedItcCess', label: 'gst.colItcCess', kind: 'money' },
  { field: 'itcIntegratedTaxAmount', label: 'gst.colItcIgst', kind: 'money' },
  { field: 'itcCentralTaxAmount', label: 'gst.colItcCgst', kind: 'money' },
  { field: 'itcStateUtTaxAmount', label: 'gst.colItcSgst', kind: 'money' },
  { field: 'itcCessAmount', label: 'gst.colItcCess', kind: 'money' },
  { field: 'ecommerceGstin', label: 'gst.colEcommerce', kind: 'text' },
];

function shown(value: GstLine[string], kind: Kind): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return kind === 'money' ? rupees(value) : kind === 'rate' ? percent(value) : count(value);
  }
  if (typeof value === 'boolean') return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function firstText(line: GstLine, fields: readonly string[]): string | null {
  for (const field of fields) {
    const text = shown(line[field], 'text');
    if (text) return text;
  }
  return null;
}

/** What names a row: its document number, else its HSN, kind of document, description or place. */
const TITLE_FIELDS = [
  'invoiceNo',
  'noteNumber',
  'billOfEntryNo',
  'hsn',
  'natureOfDocument',
  'description',
  'placeOfSupply',
] as const;

/** The row's main amount: the first of these the row has. */
const VALUE_FIELDS: ReadonlyArray<{ field: string; kind: Kind }> = [
  { field: 'invoiceValue', kind: 'money' },
  { field: 'noteValue', kind: 'money' },
  { field: 'billOfEntryValue', kind: 'money' },
  { field: 'taxableValue', kind: 'money' },
  { field: 'totalValue', kind: 'money' },
  { field: 'grossAdvanceReceivedOrAdjusted', kind: 'money' },
  { field: 'grossAdvancePaid', kind: 'money' },
  { field: 'grossAdvanceToBeAdjusted', kind: 'money' },
  { field: 'totalNumber', kind: 'count' },
];

export function gstLineItem(line: GstLine, index: number): ReportItem {
  const title = firstText(line, TITLE_FIELDS) ?? t('gst.lineNumber', { number: index + 1 });
  const value = VALUE_FIELDS.map(({ field, kind }) => shown(line[field], kind)).find(Boolean);
  const rate = typeof line.rate === 'number' ? t('gst.atRate', { rate: percent(line.rate) }) : null;
  const who = firstText(line, ['receiverName', 'supplierName', 'recipientGstin', 'supplierGstin']);
  const date = firstText(line, ['invoiceDate', 'noteDate', 'billOfEntryDate']);
  const place = shown(line.placeOfSupply, 'text');
  return {
    key: `${index}-${title}`,
    title,
    line: dotJoin(who, date, place !== title ? place : null, rate),
    value: value ?? undefined,
    more: COLUMNS.map(({ field, label, kind }): Figure | null => {
      const text = shown(line[field], kind);
      return text ? { key: field, label: t(label), value: text } : null;
    }).filter((f): f is Figure => f !== null),
  };
}

/** A table's own totals (the server's `summary`), whatever fields it has. */
const SUMMARY: ReadonlyArray<{ field: string; label: StringId; kind: Kind }> = [
  { field: 'noOfRecipients', label: 'gst.buyers', kind: 'count' },
  { field: 'noOfSuppliers', label: 'gst.suppliers', kind: 'count' },
  { field: 'noOfInvoices', label: 'gst.invoices', kind: 'count' },
  { field: 'noOfNotes', label: 'gst.notes', kind: 'count' },
  { field: 'noOfShippingBills', label: 'gst.shippingBills', kind: 'count' },
  { field: 'noOfHsn', label: 'gst.hsnCodes', kind: 'count' },
  { field: 'totalNumber', label: 'gst.docsTotal', kind: 'count' },
  { field: 'cancelled', label: 'gst.docsCancelled', kind: 'count' },
  { field: 'totalInvoiceValue', label: 'gst.invoiceValue', kind: 'money' },
  { field: 'totalNoteValue', label: 'gst.colNoteValue', kind: 'money' },
  { field: 'totalValue', label: 'gst.colTotalValue', kind: 'money' },
  { field: 'taxableValue', label: 'gst.taxable', kind: 'money' },
  { field: 'totalTaxableValue', label: 'gst.taxable', kind: 'money' },
  { field: 'totalAdvanceReceived', label: 'gst.colAdvance', kind: 'money' },
  { field: 'totalAdvanceAdjusted', label: 'gst.colAdvance', kind: 'money' },
  { field: 'totalNilRatedSupplies', label: 'gst.colNil', kind: 'money' },
  { field: 'totalExemptedSupplies', label: 'gst.colExempt', kind: 'money' },
  { field: 'totalNonGstSupplies', label: 'gst.colNonGst', kind: 'money' },
  { field: 'totalIntegratedTax', label: 'gst.igst', kind: 'money' },
  { field: 'totalCentralTax', label: 'gst.cgst', kind: 'money' },
  { field: 'totalStateUtTax', label: 'gst.sgst', kind: 'money' },
  { field: 'integratedTaxPaid', label: 'gst.igst', kind: 'money' },
  { field: 'centralTaxPaid', label: 'gst.cgst', kind: 'money' },
  { field: 'stateUtTaxPaid', label: 'gst.sgst', kind: 'money' },
  { field: 'cessAmount', label: 'gst.cess', kind: 'money' },
  { field: 'totalCess', label: 'gst.cess', kind: 'money' },
];

export function tableFigures(table: GstTable | null): Figure[] {
  const summary = table?.summary;
  if (!summary) return [];
  return SUMMARY.map(({ field, label, kind }): Figure | null => {
    const text = shown(summary[field], kind);
    return text ? { key: field, label: t(label), value: text } : null;
  }).filter((f): f is Figure => f !== null);
}

// --- GSTR-3B: the parts beyond the summary cards --------------------------------------------------

function money(key: string, label: StringId, value: number | null | undefined): Figure | null {
  return typeof value === 'number' && value !== 0
    ? { key, label: t(label), value: rupees(value) }
    : null;
}

function group(key: string, title: StringId, figures: Array<Figure | null>): FigureGroup | null {
  const kept = present(figures);
  return kept.length > 0 ? { key, title: t(title), figures: kept } : null;
}

/** 3.1's other rows, credit reversed and section 5; a part with nothing this month is left out. */
export function gstr3bMoreGroups(report: Gstr3bReport): FigureGroup[] {
  const r = report as unknown as Gstr3bMore;
  const s31 = r.section31 ?? {};
  const s4 = r.section4 ?? {};
  const s5 = r.section5 ?? {};
  return [
    group('s31more', 'gst.s31More', [
      money('cess', 'gst.cess', s31.outwardTaxableCess),
      money('zeroIgst', 'gst.zeroRatedIgst', s31.zeroRatedIgst),
      money('rcm', 'gst.rcmValue', s31.inwardRcmValue),
      money('rcmIgst', 'gst.rcmIgst', s31.inwardRcmIgst),
      money('rcmCgst', 'gst.rcmCgst', s31.inwardRcmCgst),
      money('rcmSgst', 'gst.rcmSgst', s31.inwardRcmSgst),
      money('rcmCess', 'gst.rcmCess', s31.inwardRcmCess),
      money('nonGst', 'gst.colNonGst', s31.nonGstValue),
    ]),
    group('s4rev', 'gst.s4Reversed', [
      money('igst', 'gst.igst', s4.itcReversedOthersIgst),
      money('cgst', 'gst.cgst', s4.itcReversedOthersCgst),
      money('sgst', 'gst.sgst', s4.itcReversedOthersSgst),
    ]),
    group('s5', 'gst.s5', [
      money('exemptInter', 'gst.s5ExemptInter', s5.compExemptInterState),
      money('exemptIntra', 'gst.s5ExemptIntra', s5.compExemptIntraState),
      money('nonGstInter', 'gst.s5NonGstInter', s5.nonGstInterState),
      money('nonGstIntra', 'gst.s5NonGstIntra', s5.nonGstIntraState),
    ]),
  ].filter((g): g is FigureGroup => g !== null);
}

/** 3.2: supplies to other states, one row per place of supply. */
export function interStateItems(report: Gstr3bReport): ReportItem[] {
  const rows = (report as unknown as Gstr3bMore).interStateSupplies ?? [];
  return rows.map((row, i) => ({
    key: `${row.placeOfSupply ?? ''}-${i}`,
    title: row.placeOfSupply?.trim() || t('gst.lineNumber', { number: i + 1 }),
    line:
      typeof row.integratedTax === 'number'
        ? t('gst.igstOf', { amount: rupees(row.integratedTax) })
        : undefined,
    value: typeof row.taxableValue === 'number' ? rupees(row.taxableValue) : undefined,
  }));
}
