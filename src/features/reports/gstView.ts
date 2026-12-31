/**
 * GST returns on the phone (the web's Taxes page, `core/taxation`): one month, one return at a
 * time, as summary cards from the server's `summary` fields. Line-by-line tables stay on the
 * computer. The web adds up the GSTR-3B "paid from credit" parts and has no "total to pay"; the
 * phone lists each server part instead (a total needs a server field).
 *
 * Pure: no Expo or React Native import.
 */
import type {
  GstHsnSummary,
  Gstr1Report,
  Gstr2Report,
  Gstr2Summary,
  Gstr3bReport,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { present, type Figure, type FigureGroup } from './reportView';

export type GstReturn = 'gstr1' | 'gstr2' | 'gstr3b';

export const GST_RETURNS: ReadonlyArray<{ value: GstReturn; label: StringId }> = [
  { value: 'gstr1', label: 'gst.gstr1' },
  { value: 'gstr2', label: 'gst.gstr2' },
  { value: 'gstr3b', label: 'gst.gstr3b' },
];

function money(key: string, label: StringId, value: number | null | undefined): Figure | null {
  return value == null ? null : { key, label: t(label), value: rupees(value) };
}

function number(key: string, label: StringId, value: number | null | undefined): Figure | null {
  return value == null ? null : { key, label: t(label), value: count(value) };
}

/** A group with nothing in it this month (every figure 0) is left out. */
function group(key: string, title: StringId, figures: Array<Figure | null>): FigureGroup | null {
  const kept = present(figures);
  if (kept.length === 0) return null;
  return { key, title: t(title), figures: kept };
}

function nonEmpty(
  groups: Array<FigureGroup | null>,
  values: Record<string, Array<number | null | undefined>>,
): FigureGroup[] {
  return groups.filter(
    (g): g is FigureGroup =>
      g !== null && (values[g.key] ?? []).some((v) => typeof v === 'number' && v !== 0),
  );
}

function hsnGroup(key: string, title: StringId, s: GstHsnSummary | null | undefined) {
  if (!s) return null;
  return group(key, title, [
    number('codes', 'gst.hsnCodes', s.noOfHsn),
    money('taxable', 'gst.taxable', s.totalTaxableValue),
    money('igst', 'gst.igst', s.totalIntegratedTax),
    money('cgst', 'gst.cgst', s.totalCentralTax),
    money('sgst', 'gst.sgst', s.totalStateUtTax),
  ]);
}

export function gstr1Groups(r: Gstr1Report): FigureGroup[] {
  const b2b = r['b2b,sez,de']?.summary;
  const b2cl = r.b2cl?.summary;
  const b2cs = r.b2cs?.summary;
  const cdnr = r.cdnr?.summary;
  const cdnur = r.cdnur?.summary;
  const hsnB2b = r['hsn(b2b)']?.summary;
  const hsnB2c = r['hsn(b2c)']?.summary;
  const docs = r.docs?.summary;
  return nonEmpty(
    [
      b2b
        ? group('b2b', 'gst.b2b', [
            number('invoices', 'gst.invoices', b2b.noOfInvoices),
            number('buyers', 'gst.buyers', b2b.noOfRecipients),
            money('value', 'gst.invoiceValue', b2b.totalInvoiceValue),
            money('taxable', 'gst.taxable', b2b.taxableValue),
          ])
        : null,
      b2cl
        ? group('b2cl', 'gst.b2cl', [
            number('invoices', 'gst.invoices', b2cl.noOfInvoices),
            money('taxable', 'gst.taxable', b2cl.totalTaxableValue),
          ])
        : null,
      b2cs
        ? group('b2cs', 'gst.b2cs', [money('taxable', 'gst.taxable', b2cs.totalTaxableValue)])
        : null,
      cdnr
        ? group('cdnr', 'gst.cdnr', [
            number('notes', 'gst.notes', cdnr.noOfNotes),
            money('taxable', 'gst.taxable', cdnr.totalTaxableValue),
          ])
        : null,
      cdnur
        ? group('cdnur', 'gst.cdnur', [
            number('notes', 'gst.notes', cdnur.noOfNotes),
            money('taxable', 'gst.taxable', cdnur.totalTaxableValue),
          ])
        : null,
      hsnGroup('hsnB2b', 'gst.hsnB2b', hsnB2b),
      hsnGroup('hsnB2c', 'gst.hsnB2c', hsnB2c),
      docs
        ? group('docs', 'gst.docs', [
            number('total', 'gst.docsTotal', docs.totalNumber),
            number('cancelled', 'gst.docsCancelled', docs.cancelled),
          ])
        : null,
    ],
    {
      b2b: [b2b?.noOfInvoices, b2b?.taxableValue],
      b2cl: [b2cl?.noOfInvoices, b2cl?.totalTaxableValue],
      b2cs: [b2cs?.totalTaxableValue],
      cdnr: [cdnr?.noOfNotes],
      cdnur: [cdnur?.noOfNotes],
      hsnB2b: [hsnB2b?.noOfHsn],
      hsnB2c: [hsnB2c?.noOfHsn],
      docs: [docs?.totalNumber],
    },
  );
}

function gstr2Group(key: string, title: StringId, s: Gstr2Summary | null | undefined) {
  if (!s) return null;
  return group(key, title, [
    number('invoices', 'gst.invoices', s.noOfInvoices),
    number('suppliers', 'gst.suppliers', s.noOfSuppliers),
    money('value', 'gst.invoiceValue', s.totalInvoiceValue),
    money('taxable', 'gst.taxable', s.taxableValue),
    money('igst', 'gst.igst', s.integratedTaxPaid),
    money('cgst', 'gst.cgst', s.centralTaxPaid),
    money('sgst', 'gst.sgst', s.stateUtTaxPaid),
  ]);
}

export function gstr2Groups(r: Gstr2Report): FigureGroup[] {
  const sums = { b2b: r.b2b?.summary, b2bur: r.b2bur?.summary, hsnsum: r.hsnsum?.summary };
  return nonEmpty(
    [
      gstr2Group('b2b', 'gst.fromRegistered', sums.b2b),
      gstr2Group('b2bur', 'gst.fromUnregistered', sums.b2bur),
      gstr2Group('hsnsum', 'gst.hsnSummary', sums.hsnsum),
    ],
    {
      b2b: [sums.b2b?.taxableValue, sums.b2b?.noOfInvoices],
      b2bur: [sums.b2bur?.taxableValue, sums.b2bur?.noOfInvoices],
      hsnsum: [sums.hsnsum?.taxableValue],
    },
  );
}

/**
 * GSTR-3B as cards: 3.1 sales, 4 input credit, and 6.1 one card per tax with each server part
 * (payable, each credit used, cash). Empty sections still show here: a 3B with zeros is a filing.
 */
export function gstr3bGroups(r: Gstr3bReport): FigureGroup[] {
  const s31 = r.section31 ?? {};
  const s4 = r.section4 ?? {};
  const s61 = r.section61 ?? {};
  return [
    group('s31', 'gst.s31', [
      money('taxable', 'gst.taxable', s31.outwardTaxableValue),
      money('igst', 'gst.igst', s31.outwardTaxableIgst),
      money('cgst', 'gst.cgst', s31.outwardTaxableCgst),
      money('sgst', 'gst.sgst', s31.outwardTaxableSgst),
      money('zero', 'gst.zeroRated', s31.zeroRatedValue),
      money('nil', 'gst.nilExempt', s31.nilExemptValue),
    ]),
    group('s4', 'gst.s4', [
      money('igst', 'gst.igst', s4.itcOtherIgst),
      money('cgst', 'gst.cgst', s4.itcOtherCgst),
      money('sgst', 'gst.sgst', s4.itcOtherSgst),
    ]),
    group('igst', 'gst.payIgst', [
      money('payable', 'gst.payable', s61.igstPayable),
      money('itc', 'gst.fromCredit', s61.igstPaidByItc),
      money('cash', 'gst.inCash', s61.igstPaidByCash),
    ]),
    group('cgst', 'gst.payCgst', [
      money('payable', 'gst.payable', s61.cgstPayable),
      money('itcIgst', 'gst.fromIgstCredit', s61.cgstPaidByItcIgst),
      money('itcCgst', 'gst.fromCgstCredit', s61.cgstPaidByItcCgst),
      money('itcSgst', 'gst.fromSgstCredit', s61.cgstPaidByItcSgst),
      money('cash', 'gst.inCash', s61.cgstPaidByCash),
    ]),
    group('sgst', 'gst.paySgst', [
      money('payable', 'gst.payable', s61.sgstPayable),
      money('itcIgst', 'gst.fromIgstCredit', s61.sgstPaidByItcIgst),
      money('itcCgst', 'gst.fromCgstCredit', s61.sgstPaidByItcCgst),
      money('itcSgst', 'gst.fromSgstCredit', s61.sgstPaidByItcSgst),
      money('cash', 'gst.inCash', s61.sgstPaidByCash),
    ]),
    group('cess', 'gst.payCess', [money('payable', 'gst.payable', s61.cessPayable)]),
  ].filter((g): g is FigureGroup => g !== null);
}
