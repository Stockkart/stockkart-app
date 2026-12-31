import { describe, expect, it } from 'vitest';

import type { Gstr1Report, Gstr3bReport } from '../../api/contracts';
import {
  gstLineItem,
  gstr3bMoreGroups,
  gstTables,
  interStateItems,
  tableFigures,
  tableLabel,
  tableOf,
} from './gstLinesView';

const R1 = {
  period: '2026-12',
  'b2b,sez,de': {
    summary: {
      noOfRecipients: 1,
      noOfInvoices: 2,
      totalInvoiceValue: 2360,
      taxableValue: 2000,
      cessAmount: 0,
    },
    lines: [
      {
        recipientGstin: '27ABCDE1234F1Z5',
        receiverName: 'Kirana Mart',
        invoiceNo: 'INV-00012',
        invoiceDate: '12-Dec-2026',
        invoiceValue: 1180,
        placeOfSupply: '27-Maharashtra',
        reverseCharge: 'N',
        applicableTaxPct: '',
        invoiceType: 'Regular B2B',
        ecommerceGstin: '',
        rate: 18,
        taxableValue: 1000,
        cessAmount: 0,
      },
    ],
  },
  b2cs: {
    summary: { totalTaxableValue: 5000, totalCess: 0 },
    lines: [
      {
        type: 'OE',
        placeOfSupply: '27-Maharashtra',
        applicableTaxPct: '',
        rate: 5,
        taxableValue: 5000,
        cessAmount: 0,
        ecommerceGstin: '',
      },
    ],
  },
  cdnr: { summary: { noOfNotes: 0, totalTaxableValue: 0 }, lines: [] },
  'hsn(b2c)': {
    summary: {
      noOfHsn: 1,
      totalTaxableValue: 5000,
      totalIntegratedTax: 0,
      totalCentralTax: 125,
      totalStateUtTax: 125,
    },
    lines: [
      {
        hsn: '1006',
        description: 'Rice',
        uqc: 'KGS',
        totalQuantity: 100,
        totalValue: 5250,
        rate: 5,
        taxableValue: 5000,
        integratedTaxAmount: 0,
        centralTaxAmount: 125,
        stateUtTaxAmount: 125,
        cessAmount: 0,
        b2b: false,
      },
    ],
  },
  docs: {
    summary: { totalNumber: 39, cancelled: 0 },
    lines: [
      {
        natureOfDocument: 'Invoices for outward supply',
        srNoFrom: 'INV-00001',
        srNoTo: 'INV-00039',
        totalNumber: 39,
        cancelled: 0,
      },
    ],
  },
} as unknown as Gstr1Report;

describe('GST tables', () => {
  it('lists the tables that have rows, in the web order, with the server row counts', () => {
    expect(gstTables('gstr1', R1).map((t) => [t.key, t.label, t.lines])).toEqual([
      ['b2b,sez,de', 'Sales to GST-registered buyers', 1],
      ['b2cs', 'Other sales to consumers', 1],
      ['hsn(b2c)', 'HSN summary, consumers', 1],
      ['docs', 'Documents issued', 1],
    ]);
    expect(tableLabel('gstr2', 'b2bur')).toBe('Bought from unregistered suppliers');
    expect(tableLabel('gstr1', 'unknown')).toBe('unknown');
    expect(tableOf(R1, 'exp')).toBeNull();
  });

  it('an invoice row: its number, who, when, where and the rate; every column in the sheet', () => {
    const item = gstLineItem(tableOf(R1, 'b2b,sez,de')!.lines![0], 0);
    expect(item).toMatchObject({
      title: 'INV-00012',
      line: 'Kirana Mart\u00a0· 12-Dec-2026\u00a0· 27-Maharashtra\u00a0· at 18%',
      value: '₹\u00a01,180.00',
    });
    expect(item.more?.map((f) => [f.label, f.value])).toEqual([
      ['Buyer', 'Kirana Mart'],
      ["Buyer's GSTIN", '27ABCDE1234F1Z5'],
      ['Invoice number', 'INV-00012'],
      ['Invoice date', '12-Dec-2026'],
      ['Invoice value', '₹\u00a01,180.00'],
      ['Place of supply', '27-Maharashtra'],
      ['Invoice type', 'Regular B2B'],
      ['Reverse charge', 'N'],
      ['GST rate', '18%'],
      ['Taxable value', '₹\u00a01,000.00'],
      ['Cess', '₹\u00a00.00'],
    ]);
  });

  it('rows without a document are named by HSN, document kind or place', () => {
    expect(gstLineItem(tableOf(R1, 'hsn(b2c)')!.lines![0], 0)).toMatchObject({
      title: '1006',
      line: 'at 5%',
      value: '₹\u00a05,000.00',
    });
    expect(gstLineItem(tableOf(R1, 'docs')!.lines![0], 0)).toMatchObject({
      title: 'Invoices for outward supply',
      value: '39',
    });
    expect(gstLineItem(tableOf(R1, 'b2cs')!.lines![0], 0)).toMatchObject({
      title: '27-Maharashtra',
      line: 'at 5%',
    });
    expect(gstLineItem({}, 4).title).toBe('Row 5');
  });

  it('a table shows its own server totals', () => {
    expect(tableFigures(tableOf(R1, 'b2b,sez,de')).map((f) => [f.label, f.value])).toEqual([
      ['Buyers', '1'],
      ['Invoices', '2'],
      ['Invoice value', '₹\u00a02,360.00'],
      ['Taxable value', '₹\u00a02,000.00'],
      ['Cess', '₹\u00a00.00'],
    ]);
    expect(tableFigures(null)).toEqual([]);
  });
});

describe('GSTR-3B beyond the summary cards', () => {
  const R3 = {
    period: '2026-12',
    section31: {
      outwardTaxableValue: 7000,
      inwardRcmValue: 500,
      inwardRcmCgst: 45,
      nonGstValue: 0,
    },
    interStateSupplies: [{ placeOfSupply: '29-Karnataka', taxableValue: 1000, integratedTax: 180 }],
    section4: { itcOtherIgst: 10, itcReversedOthersCgst: 12.5 },
    section5: { compExemptIntraState: 300 },
  } as unknown as Gstr3bReport;

  it('adds 3.1 other rows, credit reversed and section 5, leaving out parts with nothing', () => {
    expect(
      gstr3bMoreGroups(R3).map((g) => [g.key, g.figures.map((f) => [f.key, f.value])]),
    ).toEqual([
      [
        's31more',
        [
          ['rcm', '₹\u00a0500.00'],
          ['rcmCgst', '₹\u00a045.00'],
        ],
      ],
      ['s4rev', [['cgst', '₹\u00a012.50']]],
      ['s5', [['exemptIntra', '₹\u00a0300.00']]],
    ]);
    expect(gstr3bMoreGroups({ period: '2026-12' } as Gstr3bReport)).toEqual([]);
  });

  it('3.2 is one row per place of supply', () => {
    expect(interStateItems(R3)).toEqual([
      {
        key: '29-Karnataka-0',
        title: '29-Karnataka',
        line: 'IGST ₹\u00a0180.00',
        value: '₹\u00a01,000.00',
      },
    ]);
  });
});
