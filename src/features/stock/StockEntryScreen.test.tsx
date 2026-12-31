import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { BulkStockRequest, PurchasePreview } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { todayIst } from '../../lib/today';
import { memoryDraftStorage } from './draftStore';
import { emptyDraft, emptyLine, type StockDraft } from './stockDraft';
import { StockEntryScreen } from './StockEntryScreen';

const PREVIEW: PurchasePreview = {
  lineSubTotal: 200,
  taxTotal: 10,
  invoiceTotal: 210,
  totalQuantity: 10,
};

function storedDraft(draft: StockDraft) {
  const drafts = memoryDraftStorage();
  drafts.files.set('stock-draft-s1', JSON.stringify({ savedAt: Date.now(), draft }));
  return drafts;
}

const READY: StockDraft = {
  ...emptyDraft('bill', todayIst()),
  vendor: { vendorId: 'v1', name: 'Karnataka Traders' },
  lines: [
    {
      ...emptyLine(),
      key: 'k1',
      name: 'Maggi',
      count: '10',
      cost: '20',
      selling: '25',
      hsn: '1902',
      gstRate: '5',
    },
  ],
};

describe('StockEntryScreen', () => {
  it('starts a new entry: vendor, bill, products; Save waits for a product', async () => {
    renderScreen(<StockEntryScreen />);
    expect(await screen.findByTestId('stock-vendor')).toBeTruthy();
    expect(screen.getByTestId('stock-save').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('stock-vendor-button'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorPicker');
    fireEvent.click(screen.getByTestId('stock-add-line'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockLine', {
      key: expect.any(String) as string,
    });
  });

  it('shows the server totals and saves the stock with what was paid', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      addStock: async () => ({ items: [{ id: 'i1' }], createdCount: 1 }),
    });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft(READY) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-total').textContent).toBe('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('stock-payment-ONLINE'));
    await waitFor(() =>
      expect(screen.getByTestId('stock-save').textContent).toContain('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('stock-save'));
    expect(await screen.findByTestId('stock-saved')).toBeTruthy();
    const sent = client.addStock.mock.calls[0][0] as BulkStockRequest;
    expect(sent.vendorId).toBe('v1');
    expect(sent.vendorPurchaseInvoice).toMatchObject({
      invoiceNo: '',
      invoiceTotal: 210,
      paymentMethod: 'ONLINE',
      paidAmount: 210,
    });
    expect(sent.items[0]).toMatchObject({
      name: 'Maggi',
      count: 10,
      costPrice: 20,
      sellingPrice: 25,
      sgst: '2.5',
      cgst: '2.5',
      hsn: '1902',
    });
  });

  it('lists what to fix instead of saving an incomplete entry', async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft({ ...READY, vendor: null }) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-total').textContent).toBe('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('stock-save'));
    expect((await screen.findByTestId('stock-problems')).textContent).toContain(
      'Choose the vendor.',
    );
    expect(screen.getByTestId('stock-vendor-error')).toBeTruthy();
    expect(client.addStock).not.toHaveBeenCalled();
  });

  it('an estimate has no payment, and saves to the estimate list', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      saveEntryEstimate: async () => ({ id: 'e1', estimateNo: 'EST-1', state: 'OPEN', lines: [] }),
    });
    renderScreen(<StockEntryScreen />, {
      client,
      drafts: storedDraft({ ...READY, mode: 'estimate', withGst: false }),
    });
    fireEvent.click(await screen.findByTestId('stock-save-estimate'));
    expect(screen.queryByTestId('stock-payment')).toBeNull();
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('EntryEstimates'));
    expect(client.saveEntryEstimate.mock.calls[0][0]).toBeNull();
    expect(client.saveEntryEstimate.mock.calls[0][1].lines[0].billingMode).toBe('BASIC');
  });

  it('removes a product from the entry', async () => {
    renderScreen(<StockEntryScreen />, { drafts: storedDraft(READY) });
    fireEvent.click(await screen.findByTestId('stock-line-0-remove'));
    await waitFor(() => expect(screen.queryByTestId('stock-line-0')).toBeNull());
  });
});
