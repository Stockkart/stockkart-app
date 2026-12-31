import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  CartResponse,
  InventoryItem,
  LotDetail,
  Pricing,
  SaleSummary,
  VendorBill,
} from '../../api/contracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { CustomerReturnScreen } from './CustomerReturnScreen';
import { EstimateBillScreen } from './EstimateBillScreen';
import { EstimateEditScreen } from './EstimateEditScreen';
import { PriceEditScreen } from './PriceEditScreen';
import { VendorBillAmendScreen } from './VendorBillAmendScreen';
import { VendorBillScreen } from './VendorBillScreen';

const ESTIMATE: CartResponse = {
  purchaseId: 'e1',
  estimateNo: 'EST-0020',
  estimateState: 'OPEN',
  documentType: 'ESTIMATE',
  billingMode: 'BASIC',
  status: 'CREATED',
  customerId: 'c1',
  customerName: 'Ramesh Kirana',
  items: [
    {
      inventoryId: 'basic',
      name: 'Loose Jaggery 1kg',
      quantity: 4,
      saleUnit: 'PCS',
      billingMode: 'BASIC',
      priceToRetail: 55,
      maximumRetailPrice: 60,
      totalAmount: 220,
    },
  ],
  subTotal: 220,
  taxTotal: 0,
  grandTotal: 220,
};

const BASIC_LOT: LotDetail = {
  inventoryId: 'basic',
  lotId: 'x',
  name: 'Loose Jaggery 1kg',
  barcode: '2900000000024',
  currentCount: 40,
  currentBaseCount: 40,
  priceToRetail: 55,
  maximumRetailPrice: 60,
  billingMode: 'BASIC',
  sellRestriction: 'ESTIMATE_ONLY',
};

const BILLED = {
  id: 'billed',
  lotId: 'y',
  name: 'Loose Jaggery 1kg',
  barcode: '2900000000024',
  companyName: 'Local',
  priceToRetail: 56,
  maximumRetailPrice: 60,
  currentCount: 40,
  billingMode: 'REGULAR',
  sellRestriction: 'ANY',
} as InventoryItem;

const found = (items: InventoryItem[]) => ({
  data: items,
  page: { page: 0, size: 20, totalItems: items.length, totalPages: 1 },
});

describe('Turn into a GST bill: the checklist', () => {
  it('offers billed stock for estimate-only stock and makes the bill ready to pay', async () => {
    route.params = { id: 'e1' };
    const sale = { ...ESTIMATE, purchaseId: 'n1', documentType: 'SALE', estimateState: null };
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      lotsByIds: async () => [BASIC_LOT],
      search: async () => found([BILLED]),
      createBill: async () => ({ ...sale, items: [] }),
      changeBill: async () => sale,
      bill: async () => sale,
    });
    const { storage } = renderScreen(<EstimateBillScreen />, { client });
    const card = await screen.findByTestId('estimate-bill-line-0');
    expect(screen.getByTestId('estimate-bill-intro').textContent).toContain('1 item needs');
    expect(card.textContent).toContain("without a vendor's GST bill");
    expect(card.textContent).toContain('₹\u00a056.00 each');
    // The best fix is chosen already: one tap makes the bill.
    expect(screen.getByTestId('estimate-bill-bar').textContent).toContain('1 of 1 items');
    expect(screen.getByTestId('estimate-bill-stays')).toBeTruthy();
    fireEvent.click(screen.getByTestId('estimate-bill-make'));
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('Pay'));
    expect(client.convertSellEstimate).not.toHaveBeenCalled();
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'grocery',
      purchaseId: 'n1',
      items: [{ id: 'billed', quantity: 4 }],
      customerId: 'c1',
      customerName: 'Ramesh Kirana',
    });
    expect(await storage.getItemAsync('sk.bill.s1')).toBe('n1');
  });

  it('with no billed stock the item can only be left off, and an empty bill is not made', async () => {
    route.params = { id: 'e1' };
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      lotsByIds: async () => [BASIC_LOT],
      search: async () => found([]),
    });
    renderScreen(<EstimateBillScreen />, { client });
    const card = await screen.findByTestId('estimate-bill-line-0');
    expect(card.textContent).toContain('no billed stock');
    expect(screen.queryByTestId('estimate-bill-fix-0-swap')).toBeNull();
    // Never a dead button: it says why nothing can be billed.
    fireEvent.click(screen.getByTestId('estimate-bill-make'));
    expect(screen.getByTestId('estimate-bill-bar').textContent).toContain('No item is left');
    expect(client.createBill).not.toHaveBeenCalled();
  });

  it('short stock: bill what there is, on the bill the server converts', async () => {
    route.params = { id: 'e1' };
    const regular = {
      ...ESTIMATE,
      billingMode: 'REGULAR' as const,
      items: [{ ...ESTIMATE.items[0]!, billingMode: 'REGULAR' as const, quantity: 5 }],
    };
    const client = fakeClient({
      sellEstimate: async () => regular,
      lotsByIds: async () => [
        { ...BASIC_LOT, billingMode: 'REGULAR', sellRestriction: 'ANY', currentBaseCount: 3 },
      ],
      convertSellEstimate: async () => ({
        estimateId: 'e1',
        estimateNo: 'EST',
        salePurchaseId: 's9',
      }),
      changeBill: async () => regular,
      bill: async () => ({ ...regular, purchaseId: 's9' }),
    });
    renderScreen(<EstimateBillScreen />, { client });
    const card = await screen.findByTestId('estimate-bill-line-0');
    expect(card.textContent).toContain('Only 3 in stock');
    expect(screen.getByTestId('estimate-bill-fix-0-reduce').textContent).toContain('Bill 3');
    expect(screen.queryByTestId('estimate-bill-stays')).toBeNull();
    fireEvent.click(screen.getByTestId('estimate-bill-make'));
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('Pay'));
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'grocery',
      purchaseId: 's9',
      items: [{ id: 'basic', quantity: -2 }],
    });
  });
});

describe('sell-estimate editor: camera and line price', () => {
  it('has the camera button, the line sheet and the charges row', async () => {
    route.params = { id: 'e1' };
    const client = fakeClient({
      sellEstimate: async () => ESTIMATE,
      lotsByIds: async () => [],
      changeBill: async () => ESTIMATE,
    });
    renderScreen(<EstimateEditScreen />, { client });
    await screen.findByTestId('estimate-edit-lines');
    expect(screen.getByTestId('estimate-edit-scan')).toBeTruthy();
    expect(screen.getByTestId('estimate-edit-charges')).toBeTruthy();
    fireEvent.click(screen.getByTestId('sell-line-0-edit'));
    fireEvent.change(screen.getByTestId('estimate-edit-line-sheet-price-input'), {
      target: { value: '50' },
    });
    fireEvent.click(screen.getByTestId('estimate-edit-line-sheet-save'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith({
        businessType: 'grocery',
        purchaseId: 'e1',
        items: [{ id: 'basic', unit: 'PCS', priceToRetail: 50 }],
      }),
    );
  });
});

describe('a refund over two ways', () => {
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

  it('types the cash part and sends the rest on credit', async () => {
    route.params = { sale: SALE };
    const client = fakeClient({
      customerReturns: async () => ({ refunds: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
      returnToCustomer: async () => ({
        refundId: 'r1',
        creditNoteNo: 'CN-1',
        purchaseId: 'p1',
        refundAmount: 28,
        totalItemsRefunded: 2,
        createdAt: null,
      }),
    });
    renderScreen(<CustomerReturnScreen />, { client });
    await screen.findByTestId('customer-return-line-0');
    // Nothing chosen: no rupee figure and no split yet.
    expect(screen.queryByTestId('customer-return-split-start')).toBeNull();
    fireEvent.click(screen.getByTestId('customer-return-line-0-qty-plus'));
    fireEvent.click(screen.getByTestId('customer-return-line-0-qty-plus'));
    expect(screen.getByTestId('customer-return-split-about').textContent).toContain('₹\u00a028.00');
    fireEvent.click(screen.getByTestId('customer-return-split-start'));
    fireEvent.click(screen.getByTestId('customer-return-send'));
    expect(screen.getByTestId('customer-return-split-amount-error').textContent).toContain(
      'less than',
    );
    expect(client.returnToCustomer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('customer-return-split-amount-input'), {
      target: { value: '10' },
    });
    fireEvent.click(screen.getByTestId('customer-return-split-second-CREDIT'));
    expect(screen.getByTestId('customer-return-split-rest').textContent).toBe('₹\u00a018.00');
    fireEvent.click(screen.getByTestId('customer-return-send'));
    await waitFor(() => expect(client.returnToCustomer).toHaveBeenCalledTimes(1));
    expect(client.returnToCustomer).toHaveBeenCalledWith({
      purchaseId: 'p1',
      paymentMethod: 'CREDIT_CASH',
      cashAmount: 10,
      onlineAmount: 0,
      creditAmount: 18,
      items: [{ inventoryId: 'l1', quantity: 2 }],
    });
  });
});

describe('pricing: GST, discount and rates', () => {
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
    sgst: '9',
    cgst: '9',
    billingMode: 'REGULAR',
  } as InventoryItem;

  const PRICING: Pricing = {
    id: 'pr1',
    maximumRetailPrice: 15,
    priceToRetail: 14,
    rates: [{ name: 'Wholesale', price: 12.5, manual: true }],
    defaultRate: 'priceToRetail',
    sellingPrice: 14,
    defaultRateOptions: ['priceToRetail', 'maximumRetailPrice', 'costPrice', 'Wholesale'],
  };

  it('a new GST rate and discount save with the prices in one request', async () => {
    route.params = { item: ITEM };
    const client = fakeClient({
      pricing: async () => PRICING,
      updatePrices: async () => ({ ...ITEM, lotId: 'l1', sellingPrice: 14 }),
    });
    renderScreen(<PriceEditScreen />, { client });
    fireEvent.click(await screen.findByTestId('price-edit-tax-toggle'));
    fireEvent.click(screen.getByTestId('price-edit-gst-5'));
    fireEvent.change(screen.getByTestId('price-edit-discount-input'), { target: { value: '4' } });
    fireEvent.click(screen.getByTestId('price-edit-save'));
    await waitFor(() =>
      expect(client.updatePrices).toHaveBeenCalledWith('l1', {
        sgst: '2.5',
        cgst: '2.5',
        saleAdditionalDiscount: 4,
      }),
    );
  });

  it('adds a rate and makes it the one a bill uses', async () => {
    route.params = { item: ITEM };
    const client = fakeClient({
      pricing: async () => PRICING,
      updatePricing: async (_id: string, patch: { defaultRate?: string }) => ({
        ...PRICING,
        ...(patch.defaultRate ? { defaultRate: patch.defaultRate, sellingPrice: 12.5 } : {}),
      }),
    });
    renderScreen(<PriceEditScreen />, { client });
    expect((await screen.findByTestId('rates-row-0')).textContent).toContain('Wholesale');
    fireEvent.click(screen.getByTestId('rates-add'));
    fireEvent.change(screen.getByTestId('rates-sheet-name-input'), { target: { value: 'Retail' } });
    fireEvent.change(screen.getByTestId('rates-sheet-price-input'), { target: { value: '13' } });
    fireEvent.click(screen.getByTestId('rates-sheet-save'));
    await waitFor(() =>
      expect(client.updatePricing).toHaveBeenCalledWith('pr1', {
        rates: [
          { name: 'Wholesale', price: 12.5 },
          { name: 'Retail', price: 13 },
        ],
      }),
    );
    fireEvent.click(screen.getByTestId('rates-default'));
    fireEvent.click(await screen.findByTestId('rates-default-sheet-option-Wholesale'));
    await waitFor(() =>
      expect(client.updatePricing).toHaveBeenLastCalledWith('pr1', { defaultRate: 'Wholesale' }),
    );
    expect((await screen.findByTestId('price-edit-saved')).textContent).toContain('₹\u00a012.50');
  });

  it('a member allowed only the selling price sees no GST or rates', async () => {
    route.params = { item: ITEM };
    renderScreen(<PriceEditScreen />, {
      client: fakeClient({
        pricing: async () => PRICING,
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
    expect(screen.queryByTestId('price-edit-tax')).toBeNull();
    expect(screen.queryByTestId('rates')).toBeNull();
  });
});

describe('correcting a purchase bill', () => {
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

  it('the bill offers the correction and the vendor payment', async () => {
    route.params = { id: 'vb1' };
    const client = fakeClient({ vendorBill: async () => BILL, lotsByIds: async () => [] });
    renderScreen(<VendorBillScreen />, { client });
    fireEvent.click(await screen.findByTestId('vendor-bill-amend'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorBillAmend', { bill: BILL });
    fireEvent.click(screen.getByTestId('vendor-bill-pay'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorDetail', {
      vendorId: 'v1',
      name: 'Karnataka Traders',
    });
  });

  it('checks with the server first, shows what changes, then saves the same request', async () => {
    route.params = { bill: BILL };
    const figures = {
      lineSubTotal: 460,
      taxTotal: 20,
      shippingCharge: 0,
      otherCharges: 0,
      overallDiscount: 0,
      roundOff: 0,
      invoiceTotal: 480,
    };
    const client = fakeClient({
      previewVendorBillAmend: async () => ({
        saved: figures,
        corrected: { ...figures, shippingCharge: 50, invoiceTotal: 530 },
        changedFields: ['shippingCharge', 'invoiceTotal'],
      }),
      amendVendorBill: async () => BILL,
    });
    renderScreen(<VendorBillAmendScreen />, { client });
    // Never a dead button: it says what is missing.
    fireEvent.click(screen.getByTestId('amend-submit'));
    expect(screen.getByTestId('amend-reason-error').textContent).toContain('reason');
    fireEvent.change(screen.getByTestId('amend-shippingCharge-input'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('amend-reason-input'), {
      target: { value: 'Freight was left out' },
    });
    expect(screen.getByTestId('amend-submit').textContent).toContain('Check the new total');
    fireEvent.click(screen.getByTestId('amend-submit'));
    const total = await screen.findByTestId('amend-figure-invoiceTotal');
    expect(total.textContent).toContain('₹\u00a0530.00');
    expect(total.textContent).toContain('was ₹\u00a0480.00');
    expect(client.amendVendorBill).not.toHaveBeenCalled();
    expect(screen.getByTestId('amend-submit').textContent).toContain('Save the correction');
    fireEvent.click(screen.getByTestId('amend-submit'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(client.amendVendorBill).toHaveBeenCalledWith('vb1', {
      shippingCharge: 50,
      reason: 'Freight was left out',
    });
  });
});
