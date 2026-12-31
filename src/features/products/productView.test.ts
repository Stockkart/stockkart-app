import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import { detailRows, gstRate, shortDate, stockLine } from './productView';

const MAGGI: InventoryItem = {
  id: 'i1',
  lotId: 'LOT-1',
  barcode: '8901058851434',
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  costPrice: 11,
  priceToRetail: 14,
  currentCount: 170,
  availableCount: 168,
  hsn: '1902',
  sgst: '9',
  cgst: '9',
};

describe('productView', () => {
  it('lists the batch facts in reading order', () => {
    expect(detailRows(MAGGI)).toEqual([
      { label: 'In stock', value: '168' },
      { label: 'Selling price', value: '₹\u00a014.00' },
      { label: 'MRP', value: '₹\u00a014.00' },
      { label: 'Cost', value: '₹\u00a011.00' },
      { label: 'Company', value: 'Nestle' },
      { label: 'Barcode', value: '8901058851434' },
      { label: 'HSN', value: '1902' },
      { label: 'GST', value: '18%' },
    ]);
  });

  it('leaves out what the server did not send, and reads a pharmacy batch from its vertical fields', () => {
    const rows = detailRows({
      ...MAGGI,
      costPrice: undefined,
      barcode: null,
      verticalFields: { batchNo: 'B12', expiryDate: '2027-03-31' },
    });
    expect(rows.map((r) => r.label)).not.toContain('Cost');
    expect(rows.map((r) => r.label)).not.toContain('Barcode');
    expect(rows).toContainEqual({ label: 'Batch', value: 'B12' });
    expect(rows).toContainEqual({ label: 'Expiry', value: '31\u00a0Mar\u00a02027' });
  });

  it('GST is CGST + SGST; none when neither is set', () => {
    expect(gstRate({ cgst: '2.5', sgst: '2.5' })).toBe('5%');
    expect(gstRate({ cgst: '0', sgst: '0' })).toBe('0%');
    expect(gstRate({ cgst: null, sgst: null })).toBeNull();
  });

  it('short dates and stock lines', () => {
    expect(shortDate('2026-12-31T10:00:00Z')).toBe('31\u00a0Dec\u00a02026');
    expect(shortDate('soon')).toBe('soon');
    expect(stockLine({ availableCount: null, currentCount: 3 })).toBe('3 in stock');
  });
});
