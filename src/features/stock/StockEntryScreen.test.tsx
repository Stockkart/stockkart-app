import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { BulkStockRequest, PurchasePreview } from '../../api/contracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { todayIst } from '../../lib/today';
import { memoryDraftStorage } from './draftStore';
import { UNDO_MS } from './StockDraftContext';
import { emptyDraft, emptyLine, type StockDraft } from './stockDraft';
import { StockEntryScreen } from './StockEntryScreen';
import { StockLineScreen } from './StockLineScreen';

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
  it('starts a new entry: two tiles, a live Save, and what is missing in words', async () => {
    renderScreen(<StockEntryScreen />);
    expect(await screen.findByTestId('stock-vendor')).toBeTruthy();
    expect(screen.getByTestId('stock-vendor-name').textContent).toBe('Choose the vendor');
    expect(screen.getByTestId('stock-save').getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByTestId('stock-summary-message').textContent).toBe('Choose the vendor.');
    expect(screen.getByTestId('stock-scan-bill')).toBeTruthy();
    fireEvent.click(screen.getByTestId('stock-vendor-button'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorPicker');
    fireEvent.click(screen.getByTestId('stock-add-line'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockLine', {
      key: expect.any(String) as string,
    });
  });

  it('shows the bill number and date on the header card and edits them in a sheet', async () => {
    renderScreen(<StockEntryScreen />, { drafts: storedDraft(READY) });
    expect((await screen.findByTestId('stock-bill-line')).textContent).toContain('No bill number');
    fireEvent.click(screen.getByTestId('stock-bill-button'));
    fireEvent.change(screen.getByTestId('stock-invoice-no-input'), {
      target: { value: 'GT/26/1303' },
    });
    expect(screen.getByTestId('stock-bill-line').textContent).toContain('Bill GT/26/1303');
  });

  it("each row shows the server's amount for its line; the bar shows the server's total", async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft(READY) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    expect(screen.getByTestId('stock-line-0-amount').textContent).toBe('₹\u00a0200.00');
    expect(screen.getByTestId('stock-line-0-amount-line').textContent).toBe(
      '+\u00a0GST\u00a05%\u00a0₹\u00a010.00',
    );
    // No charges typed: the one preview answers both the rows and the total.
    expect(client.previewPurchase).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('stock-line-0-line').textContent).toContain(
      '10\u00a0pieces\u00a0×\u00a0₹\u00a020.00',
    );
    expect(screen.getByTestId('stock-summary-text').textContent).toContain('1\u00a0product');
    expect(screen.getByTestId('stock-summary-message').textContent).toContain('Before');
  });

  it("with a bill discount, rows keep the paper bill's line amounts (asked without it)", async () => {
    const client = fakeClient({
      previewPurchase: async (request: { overallDiscount?: number }) =>
        request.overallDiscount
          ? { ...PREVIEW, invoiceTotal: 160, lines: [{ taxable: 152.38, tax: 7.62 }] }
          : PREVIEW,
    });
    renderScreen(<StockEntryScreen />, {
      client,
      drafts: storedDraft({ ...READY, invoiceNo: 'B1', discount: '50' }),
    });
    await waitFor(() =>
      expect(screen.getByTestId('stock-summary-amount').textContent).toBe('₹\u00a0160.00'),
    );
    await waitFor(() =>
      expect(screen.getByTestId('stock-line-0-amount').textContent).toBe('₹\u00a0200.00'),
    );
  });

  it('shows no line amount when the server sends none', async () => {
    const client = fakeClient({ previewPurchase: async () => ({ ...PREVIEW, lines: null }) });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft(READY) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    expect(screen.queryByTestId('stock-line-0-amount')).toBeNull();
  });

  it('saves the stock with what was paid, chosen in the Paid sheet', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      addStock: async () => ({ items: [{ id: 'i1' }], createdCount: 1 }),
    });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft(READY) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    expect(screen.getByTestId('stock-payment-answer').textContent).toBe('Cash');
    fireEvent.click(screen.getByTestId('stock-payment-row'));
    fireEvent.click(screen.getByTestId('stock-payment-ONLINE'));
    fireEvent.click(screen.getByTestId('stock-payment-done'));
    expect(screen.getByTestId('stock-payment-answer').textContent).toBe('Online');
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
    expect(sent.vendorPurchaseInvoice.taxTreatment).toBeUndefined();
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

  it("shows the vendor's usual GST answer without sending it as the user's choice", async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<StockEntryScreen />, {
      client,
      drafts: storedDraft({
        ...READY,
        vendor: { vendorId: 'v1', name: 'Karnataka Traders', defaultTaxTreatment: 'INCLUSIVE' },
      }),
    });
    expect((await screen.findByTestId('stock-treatment-answer')).textContent).toBe('GST included');
    await waitFor(() => expect(client.previewPurchase).toHaveBeenCalled());
    expect(client.previewPurchase.mock.calls[0][0].taxTreatment).toBeNull();
    fireEvent.click(screen.getByTestId('stock-treatment-row'));
    fireEvent.click(screen.getByTestId('stock-treatment-option-EXCLUSIVE'));
    expect(screen.getByTestId('stock-treatment-answer').textContent).toBe('GST extra');
  });

  it('says what to fix instead of saving an incomplete entry', async () => {
    const client = fakeClient({ previewPurchase: async () => PREVIEW });
    renderScreen(<StockEntryScreen />, { client, drafts: storedDraft({ ...READY, vendor: null }) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-summary-amount').textContent).toBe('₹\u00a0210.00'),
    );
    fireEvent.click(screen.getByTestId('stock-save'));
    expect(screen.getByTestId('stock-summary-message').textContent).toContain('Choose the vendor.');
    expect(screen.getByTestId('stock-vendor-error')).toBeTruthy();
    expect(client.addStock).not.toHaveBeenCalled();
  });

  it('charges live in a sheet and the row shows them; they need a bill number', async () => {
    renderScreen(<StockEntryScreen />, { drafts: storedDraft(READY) });
    expect((await screen.findByTestId('stock-charges-answer')).textContent).toBe('None');
    fireEvent.click(screen.getByTestId('stock-charges-toggle'));
    fireEvent.change(screen.getByTestId('stock-shipping-input'), { target: { value: '120' } });
    expect(screen.getByTestId('stock-charges-need-number')).toBeTruthy();
    fireEvent.click(screen.getByTestId('stock-charges-done'));
    expect(screen.getByTestId('stock-charges-toggle-line').textContent).toContain('bill number');
    fireEvent.click(screen.getByTestId('stock-bill-button'));
    fireEvent.change(screen.getByTestId('stock-invoice-no-input'), { target: { value: 'B1' } });
    expect(screen.getByTestId('stock-charges-toggle-line').textContent).toContain('Delivery');
  });

  it('an estimate has no payment, one pinned button, and saves to the estimate list', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      saveEntryEstimate: async () => ({ id: 'e1', estimateNo: 'EST-1', state: 'OPEN', lines: [] }),
    });
    renderScreen(<StockEntryScreen />, {
      client,
      drafts: storedDraft({ ...READY, mode: 'estimate', withGst: false }),
    });
    expect(await screen.findByTestId('stock-save-estimate')).toBeTruthy();
    expect(screen.queryByTestId('stock-lock-estimate')).toBeNull();
    expect(screen.queryByTestId('stock-payment-row')).toBeNull();
    expect(screen.getByTestId('stock-bill-line').textContent).toContain('No estimate number');
    fireEvent.click(screen.getByTestId('stock-save-estimate'));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('EntryEstimates'));
    expect(client.saveEntryEstimate.mock.calls[0][0]).toBeNull();
    expect(client.saveEntryEstimate.mock.calls[0][1].lines[0].billingMode).toBe('BASIC');
  });

  it('locks an estimate from the more action', async () => {
    const client = fakeClient({
      previewPurchase: async () => PREVIEW,
      saveEntryEstimate: async () => ({ id: 'e1', estimateNo: 'EST-1', state: 'OPEN', lines: [] }),
      lockEntryEstimate: async () => ({
        id: 'e1',
        estimateNo: 'EST-1',
        state: 'LOCKED',
        lines: [],
      }),
    });
    renderScreen(<StockEntryScreen />, {
      client,
      drafts: storedDraft({ ...READY, mode: 'estimate', withGst: false }),
    });
    fireEvent.click(await screen.findByTestId('stock-more'));
    fireEvent.click(screen.getByTestId('stock-more-sheet-option-lock'));
    await waitFor(() => expect(client.lockEntryEstimate).toHaveBeenCalledWith('e1'));
  });

  it('throw away is under the more action and asks first', async () => {
    renderScreen(<StockEntryScreen />, { drafts: storedDraft(READY) });
    fireEvent.click(await screen.findByTestId('stock-more'));
    fireEvent.click(screen.getByTestId('stock-more-sheet-option-discard'));
    fireEvent.click(screen.getByTestId('stock-discard-sheet-confirm'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('a product removed in its form can be put back from the entry for a few seconds', async () => {
    route.params = { key: 'k1' };
    renderScreen(
      <>
        <StockEntryScreen />
        <StockLineScreen />
      </>,
      { drafts: storedDraft(READY) },
    );
    fireEvent.click(await screen.findByTestId('stock-line-remove'));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(screen.queryByTestId('stock-line-0')).toBeNull();
    expect(screen.getByTestId('stock-removed').textContent).toContain('Removed Maggi');
    fireEvent.click(screen.getByTestId('stock-undo'));
    expect(screen.getByTestId('stock-line-0')).toBeTruthy();
    expect(screen.queryByTestId('stock-removed')).toBeNull();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByTestId('stock-line-remove'));
      expect(screen.getByTestId('stock-removed')).toBeTruthy();
      act(() => void vi.advanceTimersByTime(UNDO_MS + 10));
      expect(screen.queryByTestId('stock-removed')).toBeNull();
      expect(screen.queryByTestId('stock-line-0')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
