import { describe, expect, it } from 'vitest';

import { gstr1Groups, gstr2Groups, gstr3bGroups } from './gstView';

describe('gstView', () => {
  it('GSTR-1 shows only sections with something in them', () => {
    const groups = gstr1Groups({
      period: '2026-12',
      'b2b,sez,de': {
        summary: { noOfRecipients: 0, noOfInvoices: 0, totalInvoiceValue: 0, taxableValue: 0 },
      },
      b2cs: { summary: { totalTaxableValue: 6122.44 } },
      'hsn(b2c)': {
        summary: {
          noOfHsn: 3,
          totalTaxableValue: 6122.44,
          totalIntegratedTax: 0,
          totalCentralTax: 419.35,
          totalStateUtTax: 419.35,
        },
      },
      docs: { summary: { totalNumber: 39, cancelled: 0 } },
      hsnIssues: [],
    });
    expect(groups.map((g) => g.key)).toEqual(['b2cs', 'hsnB2c', 'docs']);
    expect(groups[0].figures).toEqual([
      { key: 'taxable', label: 'Taxable value', value: '₹\u00a06,122.44' },
    ]);
  });

  it('GSTR-2 reads its three summaries; empty months show nothing', () => {
    expect(gstr2Groups({ period: '2026-12', b2b: { summary: null } })).toEqual([]);
    const groups = gstr2Groups({
      period: '2026-12',
      b2b: {
        summary: {
          noOfSuppliers: 2,
          noOfInvoices: 3,
          totalInvoiceValue: 1180,
          taxableValue: 1000,
          integratedTaxPaid: 0,
          centralTaxPaid: 90,
          stateUtTaxPaid: 90,
        },
      },
    });
    expect(groups[0].figures.map((f) => f.label)).toContain('IGST');
  });

  it('GSTR-3B lists each 6.1 part and leaves out what the server sent as null', () => {
    const groups = gstr3bGroups({
      period: '2026-12',
      section31: { outwardTaxableValue: 6122.44, outwardTaxableCgst: 419.35 },
      section4: { itcOtherIgst: 0, itcOtherCgst: 0, itcOtherSgst: 0 },
      section61: {
        sgstPayable: 419.35,
        sgstPaidByItcIgst: null,
        sgstPaidByItcCgst: null,
        sgstPaidByItcSgst: 0,
        sgstPaidByCash: 419.35,
      },
    });
    const sgst = groups.find((g) => g.key === 'sgst');
    expect(sgst?.figures.map((f) => [f.label, f.value])).toEqual([
      ['Payable', '₹\u00a0419.35'],
      ['Paid from SGST credit', '₹\u00a00.00'],
      ['Paid in cash', '₹\u00a0419.35'],
    ]);
    expect(groups.find((g) => g.key === 'igst')).toBeUndefined();
  });
});
