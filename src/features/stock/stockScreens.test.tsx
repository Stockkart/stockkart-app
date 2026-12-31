import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { BarcodeItem, InventoryItem, RestockItem } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { barcodeLine, BarcodesScreen, generateCount, rowActions } from './BarcodesScreen';
import { canLock, EntryEstimatesScreen } from './EntryEstimatesScreen';
import { buyShort, buyText, byVendor, orderText } from './RestockScreen';
import {
  changeText,
  countImpact,
  linesToSend,
  StockCorrectionsScreen,
} from './StockCorrectionsScreen';
import { newVendorErrors, vendorLine, VendorPickerScreen } from './VendorPickerScreen';

const LOT = {
  id: 'i1',
  name: 'Maggi',
  currentCount: 10,
  costPrice: 11,
  priceToRetail: 14,
} as InventoryItem;

describe('stock corrections', () => {
  it('a count is the shelf number: loss at cost, gain at selling price', () => {
    expect(countImpact({ item: LOT, counted: '8' })).toEqual({ change: -2, impact: -22 });
    expect(countImpact({ item: LOT, counted: '13' })).toEqual({ change: 3, impact: 42 });
    expect(countImpact({ item: LOT, counted: '' })).toBeNull();
  });

  it('sends only counts that differ from the system', () => {
    expect(
      linesToSend([
        { item: LOT, counted: '10' },
        { item: { ...LOT, id: 'i2' }, counted: '7' },
        { item: { ...LOT, id: 'i3' }, counted: '' },
      ]),
    ).toEqual([{ inventoryId: 'i2', requestedCurrentCount: 7 }]);
  });

  it('count a batch and send it for approval', async () => {
    const client = fakeClient({
      search: async () => ({
        data: [LOT],
        page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
      }),
      createCorrection: async () => ({ id: 'c1', status: 'PENDING', lines: [] }),
    });
    renderScreen(<StockCorrectionsScreen />, { client });
    fireEvent.change(await screen.findByTestId('count-search'), { target: { value: 'mag' } });
    fireEvent.click(await screen.findByTestId('count-result-i1'));
    fireEvent.change(screen.getByTestId('count-row-0-counted-input'), { target: { value: '8' } });
    expect(screen.getByTestId('count-row-0-counted-helper').textContent).toContain('2 less');
    fireEvent.click(screen.getByTestId('count-send'));
    await waitFor(() =>
      expect(client.createCorrection).toHaveBeenCalledWith({
        note: 'Shelf count from the phone',
        lines: [{ inventoryId: 'i1', requestedCurrentCount: 8 }],
      }),
    );
  });

  it('an approver approves a pending count', async () => {
    const pending = {
      id: 'c1',
      status: 'PENDING',
      lines: [
        {
          lineId: 'l1',
          inventoryId: 'i1',
          productName: 'Maggi',
          previousCurrentCount: 10,
          requestedCurrentCount: 8,
          status: 'PENDING',
        },
      ],
    };
    const client = fakeClient({
      corrections: async () => ({
        corrections: [pending],
        page: { page: 0, size: 30, totalItems: 1, totalPages: 1 },
      }),
      approveCorrectionLine: async () => pending,
    });
    renderScreen(<StockCorrectionsScreen />, { client });
    fireEvent.click(await screen.findByTestId('corrections-tabs-pending'));
    fireEvent.click(await screen.findByTestId('pending-l1-approve'));
    await waitFor(() => expect(client.approveCorrectionLine).toHaveBeenCalledWith('c1', 'l1'));
  });
});

describe('vendor picker', () => {
  it('a new vendor needs a name, a phone, and a GSTIN or a state', () => {
    expect(newVendorErrors({ name: '', phone: '12', gstin: '', stateCode: '', city: '' })).toEqual({
      name: 'Enter the vendor name.',
      phone: 'Enter a 10-digit mobile number.',
      stateCode: "Choose the vendor's state, or enter their GSTIN under More details.",
    });
    expect(
      newVendorErrors({
        name: 'Ravi',
        phone: '9812345678',
        gstin: '29ABCDE1234F1ZW',
        stateCode: '',
        city: '',
      }),
    ).toEqual({});
    expect(
      newVendorErrors({ name: 'Ravi', phone: '9812345678', gstin: 'BAD', stateCode: '', city: '' })
        .gstin,
    ).toBeTruthy();
  });

  it('search picks a vendor for the entry', async () => {
    const client = fakeClient({
      searchVendors: async () => [{ vendorId: 'v1', name: 'Karnataka Traders' }],
    });
    renderScreen(<VendorPickerScreen />, { client });
    fireEvent.change(screen.getByTestId('vendor-search'), { target: { value: 'kar' } });
    fireEvent.click(await screen.findByTestId('vendor-row-v1'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('lists the vendors at once, one line under each name', async () => {
    const client = fakeClient({
      vendorList: async () => ({
        data: [
          {
            vendorId: 'v1',
            name: 'Karnataka Traders',
            contactPhone: '9844001122',
            gstinUin: '29AAACK1234A1Z6',
          },
          { vendorId: 'v2', name: 'Local Farm Supply', gstinUin: '29AAACK1234A1Z7' },
        ],
        page: 0,
        limit: 30,
        total: 2,
        totalPages: 1,
      }),
    });
    renderScreen(<VendorPickerScreen />, { client });
    expect((await screen.findByTestId('vendor-row-v1-line')).textContent).toBe('9844001122');
    expect(screen.getByTestId('vendor-row-v2-line').textContent).toBe('29AAACK1234A1Z7');
    expect(vendorLine({ vendorId: 'v3', name: 'X' })).toBeUndefined();
    expect(screen.queryByTestId('vendor-name')).toBeNull();
    fireEvent.click(screen.getByTestId('vendor-row-v2'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('New vendor opens the form: name, phone and state first; the rule is said plainly', async () => {
    const client = fakeClient({
      createVendor: async () => ({ vendorId: 'v9', name: 'Gupta Traders' }),
    });
    renderScreen(<VendorPickerScreen />, { client });
    fireEvent.click(await screen.findByTestId('vendor-new'));
    expect(screen.queryByTestId('vendor-gstin')).toBeNull();
    fireEvent.click(screen.getByTestId('vendor-save'));
    expect(screen.getByTestId('vendor-name-error').textContent).toBe('Enter the vendor name.');
    expect(screen.getByTestId('vendor-state-error').textContent).toBe(
      "Choose the vendor's state, or enter their GSTIN under More details.",
    );
    expect(client.createVendor).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('vendor-name-input'), {
      target: { value: 'Gupta Traders' },
    });
    expect(screen.queryByTestId('vendor-name-error')).toBeNull();
    fireEvent.change(screen.getByTestId('vendor-phone-input'), {
      target: { value: '9812345678' },
    });
    // With a GSTIN the state is not asked.
    fireEvent.click(screen.getByTestId('vendor-more-toggle'));
    fireEvent.change(screen.getByTestId('vendor-gstin-input'), {
      target: { value: '29abcde1234f1zw' },
    });
    expect(screen.queryByTestId('vendor-state')).toBeNull();
    expect(screen.getByTestId('vendor-state-not-needed')).toBeTruthy();
    fireEvent.click(screen.getByTestId('vendor-save'));
    await waitFor(() =>
      expect(client.createVendor).toHaveBeenCalledWith({
        name: 'Gupta Traders',
        contactPhone: '9812345678',
        gstinUin: '29ABCDE1234F1ZW',
      }),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });
});

describe('entry estimates', () => {
  it('an open estimate without GST can be kept as estimate stock, after a confirm', async () => {
    const summary = {
      id: 'e1',
      estimateNo: 'EST-1',
      state: 'OPEN' as const,
      itemCount: 2,
      invoiceTotal: 120,
      taxable: false,
      awaitingConversion: false,
    };
    const client = fakeClient({
      entryEstimates: async () => ({
        estimates: [summary],
        total: 1,
        page: 0,
        size: 20,
        totalPages: 1,
      }),
      lockEntryEstimate: async () => ({ ...summary, lines: [] }),
    });
    renderScreen(<EntryEstimatesScreen />, { client });
    fireEvent.click(await screen.findByTestId('estimate-e1-more'));
    fireEvent.click(screen.getByTestId('estimates-more-option-lock'));
    expect(screen.getByTestId('estimates-confirm-panel').textContent).toContain(
      'sold only on estimates',
    );
    fireEvent.click(screen.getByTestId('estimates-confirm-confirm'));
    await waitFor(() => expect(client.lockEntryEstimate).toHaveBeenCalledWith('e1'));
  });

  it('"Turn into a bill" is the main button of an open estimate and opens the check screen', async () => {
    const summary = {
      id: 'e2',
      estimateNo: 'EST-2',
      state: 'OPEN' as const,
      itemCount: 1,
      invoiceTotal: 60,
      taxable: true,
      awaitingConversion: false,
    };
    const client = fakeClient({
      entryEstimates: async () => ({
        estimates: [summary],
        total: 1,
        page: 0,
        size: 20,
        totalPages: 1,
      }),
      entryEstimate: async () => ({
        id: 'e2',
        estimateNo: 'EST-2',
        state: 'OPEN',
        lines: [{ name: 'Maggi', count: 5, costPrice: 10, sellingPrice: 12 }],
      }),
    });
    renderScreen(<EntryEstimatesScreen />, { client });
    // An estimate with GST has no lock to offer: only Edit and Throw away next to the main button.
    expect(canLock(summary)).toBe(false);
    await screen.findByTestId('estimate-e2-convert');
    expect(screen.queryByTestId('estimate-e2-more')).toBeNull();
    fireEvent.click(screen.getByTestId('estimate-e2-convert'));
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('EstimateToBill'));
    expect(client.lockEntryEstimate).not.toHaveBeenCalled();
  });
});

describe('barcodes and restock', () => {
  it('makes 1 to 500 barcodes', () => {
    expect(generateCount('10')).toBe(10);
    expect(generateCount('0')).toBeNull();
    expect(generateCount('501')).toBeNull();
    expect(generateCount('2.5')).toBeNull();
  });

  const row = (over: Partial<RestockItem>): RestockItem => ({
    productId: 'p',
    name: 'Maggi',
    status: 'LOW',
    soldLast30: 30,
    dailySale: 1,
    stock: 2,
    usableStock: 2,
    suggestedQuantity: 36,
    suggestedPacks: 3,
    packSize: 12,
    packUnitLabel: 'BOX',
    baseUnitLabel: 'PIECES',
    ...over,
  });

  it('says what to buy in packs, groups by vendor and writes the order without prices', () => {
    expect(buyText(row({}))).toBe('3 BOX (36 PIECES)');
    expect(buyText(row({ packSize: null, suggestedPacks: null }))).toBe('36 PIECES');
    const groups = byVendor([
      row({ productId: 'a', vendorName: null, estimatedCost: 5 }),
      row({ productId: 'b', vendorName: 'Karnataka Traders', estimatedCost: 100 }),
    ]);
    expect(groups.map((g) => g.vendor)).toEqual(['Karnataka Traders', 'No vendor yet']);
    expect(orderText('Sharma Store', groups[0])).toBe(
      'Order from Sharma Store\nTo: Karnataka Traders\n\n1. Maggi — 3 BOX (36 PIECES)',
    );
  });
});

// --- UI pass (screens 1): Barcodes, Stock corrections and Restock rows ---
describe('barcodes, corrections and restock rows', () => {
  const code = (over: Partial<BarcodeItem>): BarcodeItem =>
    ({ code: 'SK4E565SHR03UT', source: 'GENERATED', status: 'UNUSED', ...over } as BarcodeItem);

  it('a barcode row says where it is; a tap offers what can be done with it', () => {
    expect(barcodeLine(code({}))).toBe('Not used');
    expect(
      barcodeLine(code({ status: 'ATTACHED', labelName: 'Tata Salt', batchId: 'shelf A' })),
    ).toBe('On a product\u00a0· Tata Salt\u00a0· Batch shelf A');
    expect(rowActions(code({}), true).map((a) => a.key)).toEqual(['attach', 'remove']);
    expect(rowActions(code({}), false).map((a) => a.key)).toEqual(['attach', 'ask']);
    expect(
      rowActions(code({ deleteRequestedAt: '2026-12-31T10:00:00Z' }), true).map((a) => a.key),
    ).toEqual(['attach', 'keep', 'remove']);
    expect(rowActions(code({ status: 'ATTACHED' }), true)).toEqual([]);
    expect(rowActions(code({ source: 'EXISTING' }), true)).toEqual([]);
  });

  it('the list comes first; Make new barcodes is pinned and never a dead button', async () => {
    const client = fakeClient({
      barcodes: async () => [code({})],
      generateBarcodes: async () => [code({}), code({ code: 'B2' })],
    });
    renderScreen(<BarcodesScreen />, { client });
    expect(await screen.findByTestId('barcode-SK4E565SHR03UT')).toBeTruthy();
    fireEvent.click(screen.getByTestId('barcodes-make-open'));
    fireEvent.change(screen.getByTestId('barcodes-count-input'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('barcodes-make'));
    expect(screen.getByTestId('barcodes-count-error').textContent).toBe('Enter 1 to 500.');
    expect(client.generateBarcodes).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('barcodes-count-input'), { target: { value: '2' } });
    expect(screen.queryByTestId('barcodes-count-error')).toBeNull();
    fireEvent.click(screen.getByTestId('barcodes-make'));
    await waitFor(() => expect(client.generateBarcodes).toHaveBeenCalledWith(2, ''));
    expect((await screen.findByTestId('barcodes-message')).textContent).toBe('2 barcodes made.');
    // A tap on an unused code: put it on a product, or remove it.
    fireEvent.click(screen.getByTestId('barcode-SK4E565SHR03UT'));
    expect(screen.getByTestId('barcode-sheet-attach')).toBeTruthy();
  });

  it('a count change reads in plain words', () => {
    expect(changeText(10, 12)).toBe('System\u00a010\u00a0· Counted\u00a012\u00a0· 2\u00a0more');
    expect(changeText(12, 11)).toBe('System\u00a012\u00a0· Counted\u00a011\u00a0· 1\u00a0less');
    expect(changeText(10, 10)).toBe('System\u00a010\u00a0· Counted\u00a010\u00a0· No\u00a0change');
  });

  it('history shows approved and rejected differently', async () => {
    const client = fakeClient({
      corrections: async () => ({
        corrections: [
          {
            id: 'c1',
            status: 'APPROVED',
            lines: [
              {
                lineId: 'l1',
                inventoryId: 'i1',
                productName: 'Maggi',
                previousCurrentCount: 10,
                requestedCurrentCount: 12,
                status: 'APPROVED',
              },
              {
                lineId: 'l2',
                inventoryId: 'i2',
                productName: 'Salt',
                previousCurrentCount: 12,
                requestedCurrentCount: 11,
                status: 'REJECTED',
              },
            ],
          },
        ],
        page: { page: 0, size: 80, totalItems: 1, totalPages: 1 },
      }),
    });
    renderScreen(<StockCorrectionsScreen />, { client });
    fireEvent.click(await screen.findByTestId('corrections-tabs-history'));
    expect((await screen.findByTestId('history-l1-status')).textContent).toBe('Approved');
    expect(screen.getByTestId('history-l2-status').textContent).toBe('Rejected');
    expect(screen.getByTestId('history-l1').textContent).toContain('2\u00a0more');
    expect(screen.getByTestId('history-l2').textContent).toContain('Stays at 12 (counted 11)');
  });

  it('the send button is always live and says what is missing', async () => {
    const client = fakeClient({
      search: async () => ({
        data: [LOT],
        page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
      }),
    });
    renderScreen(<StockCorrectionsScreen />, { client });
    fireEvent.change(await screen.findByTestId('count-search'), { target: { value: 'mag' } });
    fireEvent.click(await screen.findByTestId('count-result-i1'));
    expect(screen.getByTestId('count-send').hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByTestId('count-send'));
    expect(screen.getByTestId('count-message').textContent).toContain('differs from the system');
    expect(client.createCorrection).not.toHaveBeenCalled();
  });

  it('a restock row shows what to buy in everyday words', () => {
    const item = {
      productId: 'p',
      name: 'Maggi',
      status: 'LOW',
      suggestedQuantity: 36,
      suggestedPacks: 3,
      packSize: 12,
      packUnitLabel: 'BOX',
      baseUnitLabel: 'PIECES',
    } as RestockItem;
    expect(buyShort(item)).toEqual({ amount: '3\u00a0box', line: '36\u00a0pieces' });
    expect(buyShort({ ...item, packSize: null, suggestedPacks: null })).toEqual({
      amount: '36\u00a0pieces',
      line: 'to buy',
    });
  });
});
