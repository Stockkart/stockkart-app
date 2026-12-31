import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { BulkStockRequest, PurchasePreview } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { todayIst } from '../../lib/today';
import { memoryDraftStorage } from './draftStore';
import { EstimateToBillScreen } from './EstimateToBillScreen';
import { emptyDraft, emptyLine, type StockDraft } from './stockDraft';

const PREVIEW: PurchasePreview = {
  lineSubTotal: 200,
  taxTotal: 10,
  invoiceTotal: 210,
  totalQuantity: 10,
  lines: [{ taxable: 200, ratePct: 5, tax: 10 }],
};

function storedDraft(draft: StockDraft) {
  const drafts = memoryDraftStorage();
  drafts.files.set('stock-draft-s1', JSON.stringify({ savedAt: Date.now(), draft }));
  return drafts;
}

/** An estimate typed without GST and without a vendor: the hardest case to turn into a bill. */
const ESTIMATE: StockDraft = {
  ...emptyDraft('bill', todayIst()),
  estimateId: 'e1',
  estimateNo: 'EST-1',
  lines: [{ ...emptyLine(), key: 'k1', name: 'Maggi', count: '10', cost: '20', selling: '25' }],
};

describe('EstimateToBillScreen', () => {
  it('lists only what is missing, with the controls in place', async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<EstimateToBillScreen />, { client, drafts: storedDraft(ESTIMATE) });
    expect(await screen.findByTestId('to-bill-vendor-pick')).toBeTruthy();
    expect((await screen.findByTestId('to-bill-line-0-name')).textContent).toBe('Maggi');
    expect(screen.getByTestId('to-bill-summary-message').textContent).toBe('2 things left to fill');
    // Save is never dead: pressing it says what each thing needs.
    fireEvent.click(screen.getByTestId('to-bill-save'));
    expect(screen.getByTestId('to-bill-line-0-hsn-error').textContent).toBe('Enter the HSN code.');
    expect(screen.getByTestId('to-bill-line-0-gst-error')).toBeTruthy();
    expect(client.addStock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('to-bill-vendor-pick'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorPicker');
  });

  it('fills HSN and GST in place, saves the bill and marks the estimate, with no lock', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      addStock: async () => ({
        items: [{ id: 'i1', barcode: 'SK1' }],
        createdCount: 1,
        vendorPurchaseInvoiceId: 'vpi1',
      }),
      markEntryEstimateConverted: async () => ({ id: 'e1' }),
    });
    renderScreen(<EstimateToBillScreen />, {
      client,
      drafts: storedDraft({ ...ESTIMATE, vendor: { vendorId: 'v1', name: 'Karnataka Traders' } }),
    });
    fireEvent.change(await screen.findByTestId('to-bill-line-0-hsn-input'), {
      target: { value: '1902' },
    });
    fireEvent.click(screen.getByTestId('to-bill-line-0-gst-5'));
    // The answered line stays listed, ticked, so a wrong tap can be put right.
    expect(screen.getByTestId('to-bill-line-0-done')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('to-bill-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('to-bill-payment-CREDIT'));
    fireEvent.click(screen.getByTestId('to-bill-save'));
    await waitFor(() => expect(client.addStock).toHaveBeenCalledTimes(1));
    const sent = client.addStock.mock.calls[0][0] as BulkStockRequest;
    expect(sent.vendorId).toBe('v1');
    expect(sent.items[0]).toMatchObject({ billingMode: 'REGULAR', hsn: '1902', sgst: '2.5' });
    expect(sent.vendorPurchaseInvoice).toMatchObject({ invoiceTotal: 210, paidAmount: 0 });
    await waitFor(() =>
      expect(client.markEntryEstimateConverted).toHaveBeenCalledWith('e1', 'vpi1'),
    );
    expect(client.lockEntryEstimate).not.toHaveBeenCalled();
    expect(await screen.findByTestId('stock-saved-estimate')).toBeTruthy();
    expect(screen.getByTestId('stock-share-labels')).toBeTruthy();
  });

  it("fills a catalog product's HSN and GST from its last purchase, and says so", async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      lastInventory: async () => ({ hsn: '1902', cgst: '2.5', sgst: '2.5' }),
    });
    renderScreen(<EstimateToBillScreen />, {
      client,
      drafts: storedDraft({
        ...ESTIMATE,
        vendor: { vendorId: 'v1', name: 'Karnataka Traders' },
        lines: [{ ...ESTIMATE.lines[0], productId: 'p1' }],
      }),
    });
    expect((await screen.findByTestId('to-bill-ready')).textContent).toContain(
      'Nothing is missing',
    );
    expect(client.lastInventory).toHaveBeenCalledWith('p1');
    expect(screen.queryByTestId('to-bill-gst')).toBeNull();
  });

  it('one tap sets the same GST on every product still without one', async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<EstimateToBillScreen />, {
      client,
      drafts: storedDraft({
        ...ESTIMATE,
        lines: [
          { ...ESTIMATE.lines[0], hsn: '1902' },
          { ...ESTIMATE.lines[0], key: 'k2', name: 'Tata Salt', hsn: '2501' },
        ],
      }),
    });
    fireEvent.click(await screen.findByTestId('to-bill-gst-all-5'));
    expect(screen.getByTestId('to-bill-line-0-done')).toBeTruthy();
    expect(screen.getByTestId('to-bill-line-1-done')).toBeTruthy();
    expect(screen.queryByTestId('to-bill-gst-all')).toBeNull();
  });

  it('an open estimate is saved as the bill first, so its record matches the bill', async () => {
    const order: string[] = [];
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      saveEntryEstimate: async () => {
        order.push('estimate');
        return { id: 'e1', estimateNo: 'EST-1', state: 'OPEN', lines: [] };
      },
      addStock: async () => {
        order.push('bill');
        return { items: [], createdCount: 1, vendorPurchaseInvoiceId: 'vpi1' };
      },
      markEntryEstimateConverted: async () => ({ id: 'e1' }),
    });
    renderScreen(<EstimateToBillScreen />, {
      client,
      drafts: storedDraft({
        ...ESTIMATE,
        estimateOpen: true,
        vendor: { vendorId: 'v1', name: 'Karnataka Traders' },
        lines: [{ ...ESTIMATE.lines[0], hsn: '1902', gstRate: '5' }],
      }),
    });
    await waitFor(() =>
      expect(screen.getByTestId('to-bill-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('to-bill-save'));
    await waitFor(() => expect(client.markEntryEstimateConverted).toHaveBeenCalled());
    expect(order).toEqual(['estimate', 'bill']);
    expect(client.saveEntryEstimate.mock.calls[0][0]).toBe('e1');
    expect(
      (client.saveEntryEstimate.mock.calls[0][1] as { lines: Array<{ billingMode: string }> })
        .lines[0].billingMode,
    ).toBe('REGULAR');
  });

  it('says so when no estimate is open on the phone', async () => {
    renderScreen(<EstimateToBillScreen />);
    expect(await screen.findByTestId('to-bill-gone')).toBeTruthy();
  });
});
