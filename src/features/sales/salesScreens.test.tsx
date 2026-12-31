import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  CartResponse,
  InventoryItem,
  LotDetail,
  SaleSummary,
  VendorBill,
} from '../../api/contracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { StockCorrectionsScreen } from '../stock/StockCorrectionsScreen';
import { CustomerReturnScreen } from './CustomerReturnScreen';
import { EstimateDetailScreen } from './EstimateDetailScreen';
import { EstimateEditScreen } from './EstimateEditScreen';
import { HistoryScreen, ReturnToCustomerScreen, ReturnToVendorScreen } from './HistoryScreen';
import { PriceEditScreen } from './PriceEditScreen';
import { PricingScreen } from './PricingScreen';
import { ReturnDoneScreen } from './ReturnDoneScreen';
import { SaleDetailScreen } from './SaleDetailScreen';
import { SellEstimatesScreen } from './SellEstimatesScreen';
import { VendorBillScreen } from './VendorBillScreen';
import { VendorReturnScreen } from './VendorReturnScreen';

const SALE: SaleSummary = {
  purchaseId: 'p1',
  invoiceNo: 'INV-0042',
  status: 'COMPLETED',
  soldAt: '2026-12-31T04:42:00Z',
  paymentMethod: 'CASH',
  customerId: 'c1',
  customerName: 'Meena Iyer',
  customerPhone: '9845012345',
  subTotal: 40,
  taxTotal: 2,
  grandTotal: 42,
  items: [
    {
      inventoryId: 'l1',
      sellableRef: 'inventory:l1',
      name: 'Maggi',
      quantity: 3,
      priceToRetail: 14,
      maximumRetailPrice: 14,
      totalAmount: 42,
    },
  ],
};

const salePage = (rows: SaleSummary[]) => ({
  purchases: rows,
  page: 1,
  limit: 20,
  total: rows.length,
  totalPages: 1,
});

const BILL: VendorBill = {
  id: 'vb1',
  vendorId: 'v1',
  vendorName: 'Karnataka Traders',
  invoiceNo: 'KT-9',
  invoiceDate: '2026-12-30',
  invoiceTotal: 480,
  paymentMethod: 'CASH',
  paidAmount: 480,
  lineCount: 1,
  createdAt: null,
  lineSubTotal: 460,
  taxTotal: 20,
  lines: [
    { lineIndex: 0, name: 'Maggi', barcode: null, count: 4, costPrice: 10, inventoryId: 'l1' },
  ],
};

const LOT: LotDetail = {
  inventoryId: 'l1',
  lotId: 'vb1',
  name: 'Maggi',
  currentCount: 4,
  currentBaseCount: 48,
  unitConversions: { factor: 12 },
  priceToRetail: 14,
  maximumRetailPrice: 14,
  costPrice: 10,
};

const ESTIMATE: CartResponse = {
  purchaseId: 'e1',
  estimateNo: 'EST-0019',
  estimateState: 'OPEN',
  documentType: 'ESTIMATE',
  billingMode: 'REGULAR',
  status: 'CREATED',
  customerName: 'Meena Iyer',
  items: [
    {
      inventoryId: 'l1',
      name: 'Maggi',
      quantity: 2,
      priceToRetail: 14,
      maximumRetailPrice: 14,
      totalAmount: 28,
    },
  ],
  subTotal: 27,
  taxTotal: 1,
  grandTotal: 28,
};

describe('History', () => {
  it('lists paid bills only, searches by invoice number, and opens a bill', async () => {
    const client = fakeClient({
      sales: async () =>
        salePage([SALE, { ...SALE, purchaseId: 'open', status: 'CREATED', invoiceNo: null }]),
    });
    renderScreen(<HistoryScreen />, { client });
    fireEvent.click(await screen.findByTestId('sale-p1'));
    expect(navigation.navigate).toHaveBeenCalledWith('SaleDetail', { sale: SALE });
    expect(screen.queryByTestId('sale-open')).toBeNull();
    expect(screen.getByTestId('sale-p1').textContent).toContain('Meena Iyer');
    fireEvent.change(screen.getByTestId('sales-search'), { target: { value: 'INV-0042' } });
    await waitFor(() =>
      expect(client.sales).toHaveBeenLastCalledWith(
        expect.objectContaining({ invoiceNo: 'INV-0042' }),
        1,
      ),
    );
  });

  it('purchases open the bill; returns share their note', async () => {
    const client = fakeClient({
      vendorBills: async () => ({
        invoices: [BILL],
        page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
      }),
      customerReturns: async () => ({
        refunds: [
          {
            refundId: 'r1',
            creditNoteNo: 'CN-12',
            purchaseId: 'p1',
            invoiceNo: 'INV-0042',
            customerName: 'Meena Iyer',
            customerPhone: null,
            refundAmount: 14,
            totalItemsRefunded: 1,
            reason: null,
            createdAt: '2026-12-31T05:00:00Z',
            refundedItems: [],
          },
        ],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
    });
    const { services } = renderScreen(<HistoryScreen />, { client });
    fireEvent.click(await screen.findByTestId('history-tabs-purchases'));
    fireEvent.click(await screen.findByTestId('bill-vb1'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorBill', { id: 'vb1', summary: BILL });
    fireEvent.click(screen.getByTestId('history-tabs-returns'));
    // One tap shares the note: no one-action sheet in between.
    fireEvent.click(await screen.findByTestId('refund-r1'));
    await waitFor(() =>
      expect(services.invoices.share).toHaveBeenCalledWith(
        { url: 'https://api.test/refund/r1/pdf', headers: {} },
        'CN-12',
        'CreditNote',
      ),
    );
    expect(client.creditNotePdf).toHaveBeenCalledWith('r1', 'NORMAL');
  });

  it('Return to customer picks a paid bill and opens its return', async () => {
    renderScreen(<ReturnToCustomerScreen />, {
      client: fakeClient({ sales: async () => salePage([SALE]) }),
    });
    expect(screen.getByTestId('history-pick').textContent).toContain('returning');
    fireEvent.click(await screen.findByTestId('sale-p1'));
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerReturn', { sale: SALE });
  });

  it('Return to vendor says so when the shop has no supplier returns', async () => {
    renderScreen(<ReturnToVendorScreen />, {
      client: fakeClient({
        shopCapabilities: async () => ({ features: { vendorReturn: false } }),
      }),
    });
    expect(await screen.findByTestId('history-returns-off')).toBeTruthy();
  });
});

describe('a past sale', () => {
  it('shares the invoice in the shop layout and offers Return items', async () => {
    route.params = { sale: SALE };
    const { client, services } = renderScreen(<SaleDetailScreen />);
    expect(screen.getByTestId('sale-lines').textContent).toContain('3 × ₹\u00a014.00');
    fireEvent.click(screen.getByTestId('sale-share'));
    await waitFor(() => expect(services.invoices.share).toHaveBeenCalled());
    expect(client.invoicePdf).toHaveBeenCalledWith('p1', 'NORMAL');
    expect(screen.queryByTestId('sale-more')).toBeNull();
    expect(screen.getByTestId('sale-top-bar').textContent).toContain('Sale bill');
    expect(screen.getByTestId('sale-number').textContent).toBe(`Bill ${SALE.invoiceNo}`);
    fireEvent.click(screen.getByTestId('sale-return'));
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerReturn', { sale: SALE });
  });

  it('a cancelled bill has no invoice to share', () => {
    route.params = { sale: { ...SALE, status: 'CANCELLED' } };
    renderScreen(<SaleDetailScreen />);
    expect(screen.queryByTestId('sale-share')).toBeNull();
  });
});

describe('return to customer', () => {
  it('counts items, caps at what is left, sends once and shows the server amount next', async () => {
    route.params = { sale: SALE };
    const client = fakeClient({
      customerReturns: async () => ({
        refunds: [
          {
            refundId: 'old',
            creditNoteNo: 'CN-1',
            purchaseId: 'p1',
            invoiceNo: 'INV-0042',
            customerName: null,
            customerPhone: null,
            refundAmount: 14,
            totalItemsRefunded: 1,
            reason: null,
            createdAt: null,
            refundedItems: [
              { inventoryId: 'l1', sellableRef: null, lineRef: null, name: 'Maggi', quantity: 1 },
            ],
          },
        ],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
      returnToCustomer: async () => ({
        refundId: 'r2',
        creditNoteNo: 'CN-2',
        purchaseId: 'p1',
        refundAmount: 28,
        totalItemsRefunded: 2,
        createdAt: null,
      }),
    });
    renderScreen(<CustomerReturnScreen />, { client });
    const line = await screen.findByTestId('customer-return-line-0');
    expect(line.textContent).toContain('1 already returned');
    // Never a dead button: pressed with nothing chosen, it says what to do.
    expect(screen.getByTestId('customer-return-send').hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByTestId('customer-return-send'));
    expect(screen.getByTestId('customer-return-nothing').textContent).toContain('Choose how many');
    expect(client.returnToCustomer).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i += 1)
      fireEvent.click(screen.getByTestId('customer-return-line-0-qty-plus'));
    fireEvent.click(screen.getByTestId('customer-return-method-CREDIT'));
    fireEvent.click(screen.getByTestId('customer-return-send'));
    fireEvent.click(screen.getByTestId('customer-return-send'));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('ReturnDone', {
        kind: 'customer',
        id: 'r2',
        number: 'CN-2',
        amount: 28,
      }),
    );
    expect(client.returnToCustomer).toHaveBeenCalledTimes(1);
    expect(client.returnToCustomer).toHaveBeenCalledWith({
      purchaseId: 'p1',
      paymentMethod: 'CREDIT',
      items: [{ inventoryId: 'l1', quantity: 2 }],
    });
  });

  it('a walk-in bill cannot go on credit', async () => {
    route.params = { sale: { ...SALE, customerName: null } };
    renderScreen(<CustomerReturnScreen />);
    await screen.findByTestId('customer-return-line-0');
    expect(screen.queryByTestId('customer-return-method-CREDIT')).toBeNull();
  });

  it('the done screen shares the credit note', async () => {
    route.params = { kind: 'customer', id: 'r2', number: 'CN-2', amount: 28 };
    const { services } = renderScreen(<ReturnDoneScreen />);
    expect(screen.getByTestId('return-done-amount').textContent).toBe('₹\u00a028.00');
    fireEvent.click(screen.getByTestId('return-done-share'));
    await waitFor(() =>
      expect(services.invoices.share).toHaveBeenCalledWith(expect.anything(), 'CN-2', 'CreditNote'),
    );
  });
});

describe('purchase bill and return to vendor', () => {
  it('shows the lines, returns to vendor, and counts the bill', async () => {
    route.params = { id: 'vb1' };
    const client = fakeClient({ vendorBill: async () => BILL, lotsByIds: async () => [LOT] });
    renderScreen(<VendorBillScreen />, { client });
    expect((await screen.findByTestId('vendor-bill-lines')).textContent).toContain(
      '4 × ₹\u00a010.00',
    );
    expect(screen.getByTestId('vendor-bill-top-bar').textContent).toContain('Purchase bill');
    expect(screen.getByTestId('vendor-bill-number').textContent).toBe('Bill KT-9');
    expect(client.lotsByIds).toHaveBeenCalledWith(['l1']);
    fireEvent.click(screen.getByTestId('vendor-bill-return'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorReturn', { bill: BILL, lots: [LOT] });
    fireEvent.click(screen.getByTestId('vendor-bill-count'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockCorrections', {
      bill: expect.objectContaining({ vendorPurchaseInvoiceId: 'vb1', invoiceNo: 'KT-9' }),
    });
  });

  it('a return to vendor sends base units', async () => {
    route.params = { bill: BILL, lots: [LOT] };
    const client = fakeClient({
      returnToVendor: async () => ({
        returnId: 'd1',
        supplierCreditNoteNo: 'DN-4',
        vendorPurchaseInvoiceId: 'vb1',
        returnAmount: 240,
        totalLinesReturned: 1,
        createdAt: null,
      }),
    });
    renderScreen(<VendorReturnScreen />, { client });
    expect(screen.getByTestId('vendor-return-line-0').textContent).toContain('On hand 4');
    fireEvent.click(screen.getByTestId('vendor-return-line-0-qty-plus'));
    fireEvent.click(screen.getByTestId('vendor-return-line-0-qty-plus'));
    fireEvent.click(screen.getByTestId('vendor-return-send'));
    await waitFor(() =>
      expect(client.returnToVendor).toHaveBeenCalledWith({
        vendorPurchaseInvoiceId: 'vb1',
        paymentMethod: 'CASH',
        items: [{ inventoryId: 'l1', baseQuantityReturned: 24 }],
      }),
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('ReturnDone', {
        kind: 'vendor',
        id: 'd1',
        number: 'DN-4',
        amount: 240,
      }),
    );
  });

  it('stock corrections start with the bill batches and name the bill', async () => {
    const item = { id: 'l1', lotId: 'l1', name: 'Maggi', currentCount: 4 } as InventoryItem;
    route.params = {
      bill: { vendorPurchaseInvoiceId: 'vb1', invoiceNo: 'KT-9', vendorId: 'v1', items: [item] },
    };
    const client = fakeClient({
      createCorrection: async () => ({ id: 'c1', status: 'PENDING', lines: [] }),
    });
    renderScreen(<StockCorrectionsScreen />, { client });
    expect(screen.getByTestId('count-from-bill').textContent).toContain('KT-9');
    fireEvent.change(screen.getByTestId('count-row-0-counted-input'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('count-send'));
    await waitFor(() =>
      expect(client.createCorrection).toHaveBeenCalledWith({
        note: 'Shelf count of bill KT-9',
        lines: [{ inventoryId: 'l1', requestedCurrentCount: 3 }],
        vendorPurchaseInvoiceId: 'vb1',
        invoiceNo: 'KT-9',
        vendorId: 'v1',
      }),
    );
  });
});

describe('sell estimates', () => {
  it('lists estimates; New makes one and opens its items', async () => {
    const client = fakeClient({
      sellEstimates: async () => ({
        estimates: [
          {
            purchaseId: 'e1',
            estimateNo: 'EST-0019',
            estimateState: 'OPEN' as const,
            billingMode: 'REGULAR' as const,
            customerName: 'Meena Iyer',
            customerPhone: null,
            itemCount: 3,
            grandTotal: 2300,
            convertedToPurchaseId: null,
            updatedAt: '2026-12-31T05:00:00Z',
          },
        ],
        page: 0,
        size: 20,
        total: 1,
        totalPages: 1,
      }),
      createSellEstimate: async () => ({ ...ESTIMATE, purchaseId: 'e2' }),
    });
    renderScreen(<SellEstimatesScreen />, { client });
    expect((await screen.findByTestId('sell-estimate-e1')).textContent).toContain('3 items');
    expect(client.sellEstimates).toHaveBeenCalledWith('OPEN', '', 0);
    fireEvent.click(screen.getByTestId('sell-estimates-new'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('EstimateEdit', { id: 'e2' }),
    );
    expect(client.createSellEstimate).toHaveBeenCalledWith({ businessType: 'grocery' });
  });

  it('sharing an open estimate locks it after a confirm', async () => {
    route.params = { id: 'e1' };
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      lockSellEstimate: async () => ({ ...ESTIMATE, estimateState: 'LOCKED' }),
    });
    const { services } = renderScreen(<EstimateDetailScreen />, { client });
    // The main button is the GST bill; sharing is a row, and says it locks.
    expect((await screen.findByTestId('estimate-primary')).textContent).toContain(
      'Turn into a GST bill',
    );
    expect(screen.getByTestId('estimate-number').textContent).toBe(ESTIMATE.estimateNo);
    expect(screen.getByTestId('estimate-state').textContent).toBe('Open');
    expect(screen.getByTestId('estimate-what').textContent).toContain('price quote');
    fireEvent.click(screen.getByTestId('estimate-edit'));
    expect(navigation.navigate).toHaveBeenCalledWith('EstimateEdit', { id: 'e1' });
    expect(screen.getByTestId('estimate-lock').textContent).toContain('Locks it first');
    fireEvent.click(screen.getByTestId('estimate-lock'));
    fireEvent.click(await screen.findByTestId('estimate-confirm-confirm'));
    await waitFor(() => expect(client.lockSellEstimate).toHaveBeenCalledWith('e1'));
    // Locked so it can be shared: the PDF follows.
    await waitFor(() => expect(services.invoices.share).toHaveBeenCalled());
  });

  it('with nothing in the way, one tap makes the GST bill and opens Payment', async () => {
    route.params = { id: 'e1' };
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      lotsByIds: async () => [{ ...LOT, sellRestriction: 'ANY', billingMode: 'REGULAR' }],
      convertSellEstimate: async () => ({
        estimateId: 'e1',
        estimateNo: 'EST-0019',
        salePurchaseId: 's9',
      }),
      bill: async () => ({ ...ESTIMATE, purchaseId: 's9', documentType: 'SALE' }),
    });
    const { storage } = renderScreen(<EstimateDetailScreen />, { client });
    fireEvent.click(await screen.findByTestId('estimate-primary'));
    // No lock step and no question: the server converts an open estimate as it is.
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('Pay'));
    expect(client.lockSellEstimate).not.toHaveBeenCalled();
    expect(client.convertSellEstimate).toHaveBeenCalledWith('e1');
    expect(navigation.popTo).toHaveBeenCalledWith('Main', { screen: 'Sell' });
    expect(await storage.getItemAsync('sk.bill.s1')).toBe('s9');
  });

  it('estimate-only stock opens the checklist instead of a refusal', async () => {
    route.params = { id: 'e1' };
    const client = fakeClient({
      sellEstimate: async () => ({ ...ESTIMATE, billingMode: 'BASIC' }),
      lotsByIds: async () => [{ ...LOT, sellRestriction: 'ESTIMATE_ONLY', billingMode: 'BASIC' }],
    });
    renderScreen(<EstimateDetailScreen />, { client });
    fireEvent.click(await screen.findByTestId('estimate-primary'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('EstimateBill', { id: 'e1' }),
    );
    expect(client.convertSellEstimate).not.toHaveBeenCalled();
  });

  it('the editor adds an item to the estimate, not to the Sell bill', async () => {
    route.params = { id: 'e1' };
    const item = { id: 'l2', lotId: 'l2', name: 'Tata Salt', priceToRetail: 27 } as InventoryItem;
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      search: async () => ({
        data: [item],
        page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
      }),
      changeBill: async () => ESTIMATE,
    });
    renderScreen(<EstimateEditScreen />, { client });
    await screen.findByTestId('estimate-edit-lines');
    fireEvent.change(screen.getByTestId('estimate-edit-search'), { target: { value: 'salt' } });
    fireEvent.click(await screen.findByTestId('estimate-edit-result-l2'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith({
        businessType: 'grocery',
        purchaseId: 'e1',
        items: [{ id: 'l2', quantity: 1 }],
      }),
    );
    expect(client.createBill).not.toHaveBeenCalled();
  });
});

describe('pricing', () => {
  const ITEM = {
    id: 'l1',
    lotId: 'l1',
    pricingId: 'pr1',
    name: 'Maggi',
    companyName: 'Nestle',
    priceToRetail: 14,
    sellingPrice: 14,
    maximumRetailPrice: 15,
    costPrice: 11,
    currentCount: 20,
    barcode: null,
  } as InventoryItem;

  it('lists prices and opens the edit for an owner', async () => {
    const client = fakeClient({
      search: async () => ({
        data: [ITEM, { ...ITEM, id: 'old', pricingId: null }],
        page: { page: 0, size: 20, totalItems: 2, totalPages: 1 },
      }),
    });
    renderScreen(<PricingScreen />, { client });
    expect((await screen.findByTestId('pricing-old')).textContent).toContain(
      'Price set on the computer',
    );
    fireEvent.click(screen.getByTestId('pricing-l1'));
    expect(navigation.navigate).toHaveBeenCalledWith('PriceEdit', { item: ITEM });
  });

  it('a member without the grant only sees prices', async () => {
    renderScreen(<PricingScreen />, {
      client: fakeClient({ shopAccess: async () => ({ role: 'CASHIER', owner: false }) }),
    });
    expect(await screen.findByTestId('pricing-view-only')).toBeTruthy();
  });

  it('saves only the changed price and shows what a bill now charges', async () => {
    route.params = { item: ITEM };
    const client = fakeClient({
      updatePrices: async () => ({ ...ITEM, lotId: 'l1', priceToRetail: 13, sellingPrice: 13 }),
    });
    renderScreen(<PriceEditScreen />, { client });
    const box = await screen.findByTestId('price-edit-priceToRetail-input');
    fireEvent.change(box, { target: { value: '13' } });
    fireEvent.click(screen.getByTestId('price-edit-save'));
    await waitFor(() =>
      expect(client.updatePrices).toHaveBeenCalledWith('l1', { priceToRetail: 13 }),
    );
    expect((await screen.findByTestId('price-edit-saved')).textContent).toContain('₹\u00a013.00');
  });

  it('a cashier allowed only the selling price sees only that box', async () => {
    route.params = { item: ITEM };
    renderScreen(<PriceEditScreen />, {
      client: fakeClient({
        shopAccess: async () => ({
          role: 'CASHIER',
          owner: false,
          productSearch: {
            canView: true,
            canEdit: true,
            editMode: 'PERMISSION_BASED',
            canEditAll: false,
            editableFields: ['priceToRetail'],
          },
        }),
      }),
    });
    expect(await screen.findByTestId('price-edit-priceToRetail')).toBeTruthy();
    expect(screen.queryByTestId('price-edit-costPrice')).toBeNull();
  });
});
