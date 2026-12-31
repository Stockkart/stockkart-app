import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CartResponse, InventoryItem, ShopAccess } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { ProductDetailScreen } from './ProductDetailScreen';

const MAGGI: InventoryItem = {
  id: 'lot-maggi',
  lotId: 'LOT-1',
  barcode: '8901058851434',
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  priceToRetail: 14,
  currentCount: 170,
  availableCount: 170,
  pricingId: 'pr1',
};
/** `GET /inventory/{id}`: the full batch, with no `id` and no available count. */
const FULL = {
  lotId: 'LOT-1',
  barcode: '8901058851434',
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  priceToRetail: 14,
  currentCount: 170,
  pricingId: 'pr1',
  receivedCount: 200,
  soldCount: 30,
  thresholdCount: 20,
  vendorId: 'v1',
  hsn: '1902',
} as unknown as InventoryItem;
const OLD_BATCH: InventoryItem = { ...MAGGI, id: 'lot-old', batchNo: 'B1', availableCount: 0 };

const BILL: CartResponse = {
  purchaseId: 'p1',
  items: [],
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  status: 'CREATED',
};

const CASHIER: ShopAccess = {
  role: 'CASHIER',
  owner: false,
  stockCorrection: { canCreate: false, canApprove: false },
  productSearch: {
    canView: true,
    canEdit: false,
    editMode: 'PERMISSION_BASED',
    canEditAll: false,
    editableFields: [],
  },
};

const found = (items: InventoryItem[]) => ({
  data: items,
  page: { page: 0, size: 20, totalItems: items.length, totalPages: 1 },
  facets: {},
  appliedSort: null,
});

const push = vi.fn();
beforeEach(() => {
  push.mockClear();
  (navigation as unknown as { push: typeof push }).push = push;
});

describe('ProductDetailScreen', () => {
  it('shows the desktop’s details in three cards, the supplier and the other batches', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({
      inventoryItem: async () => FULL,
      vendor: async () => ({ vendorId: 'v1', name: 'Gupta Traders', contactPhone: '9876500000' }),
      searchProducts: async () => found([MAGGI, OLD_BATCH]),
    });
    renderScreen(<ProductDetailScreen />, { client });
    // The name heads the page; the top bar keeps the screen's name.
    expect(screen.getByTestId('product-top-bar').textContent).toContain('Product');
    expect(screen.getByTestId('product-top-bar').textContent).not.toContain('Maggi');
    expect(screen.getByTestId('product-name').textContent).toBe('Maggi Noodles 70g');
    expect((await screen.findByTestId('product-row-received')).textContent).toBe('Received200');
    expect(screen.getByTestId('product-row-sold').textContent).toBe('Sold30');
    expect(screen.getByTestId('product-row-alert').textContent).toBe(
      'Low-stock alertAt 20 or less',
    );
    expect(screen.getByTestId('product-prices').textContent).toContain('Selling price');
    expect(screen.getByTestId('product-details').textContent).toContain('8901058851434');
    expect(screen.getByTestId('product').textContent).not.toContain('computer');
    // The supplier opens the vendor's page.
    fireEvent.click(await screen.findByTestId('product-vendor-row'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorDetail', {
      vendorId: 'v1',
      name: 'Gupta Traders',
    });
    // Other batches of the same product (this one left out), sold-out ones included.
    expect(client.searchProducts).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: [{ field: 'productName', op: 'in', values: ['Maggi Noodles 70g'] }],
        includeZeroStock: true,
      }),
    );
    expect(screen.queryByTestId('product-batch-lot-maggi')).toBeNull();
    const other = screen.getByTestId('product-batch-lot-old');
    expect(other.textContent).toContain('Batch B1');
    expect(other.textContent).toContain('Sold out');
    fireEvent.click(other);
    expect(push).toHaveBeenCalledWith('ProductDetail', { item: OLD_BATCH });
  });

  it('an owner can edit, change the price, set the alert, correct and add stock', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({ inventoryItem: async () => FULL });
    renderScreen(<ProductDetailScreen />, { client });
    fireEvent.click(await screen.findByTestId('product-edit'));
    // The page hands on the whole batch, with the id the full answer does not carry.
    const item = expect.objectContaining({
      id: 'lot-maggi',
      thresholdCount: 20,
      availableCount: 170,
    });
    expect(navigation.navigate).toHaveBeenCalledWith('ProductEdit', { item });
    fireEvent.click(screen.getByTestId('product-change-price'));
    expect(navigation.navigate).toHaveBeenCalledWith('PriceEdit', { item });
    fireEvent.click(screen.getByTestId('product-correct-stock'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockCorrections');
    fireEvent.click(screen.getByTestId('product-add-stock'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
  });

  it('hides what the server would refuse: a cashier without product-edit access only adds stock', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({ inventoryItem: async () => FULL, shopAccess: async () => CASHIER });
    renderScreen(<ProductDetailScreen />, { client });
    await screen.findByTestId('product-row-received');
    await waitFor(() => expect(screen.queryByTestId('product-edit')).toBeNull());
    expect(screen.queryByTestId('product-change-price')).toBeNull();
    expect(screen.queryByTestId('product-set-alert')).toBeNull();
    expect(screen.queryByTestId('product-correct-stock')).toBeNull();
    expect(screen.getByTestId('product-add-stock')).toBeTruthy();
    expect(screen.getByTestId('product-add-to-bill')).toBeTruthy();
  });

  it('a member granted only the alert level sees just that', async () => {
    route.params = { item: MAGGI };
    const access: ShopAccess = {
      ...CASHIER,
      productSearch: {
        canView: true,
        canEdit: true,
        editMode: 'PERMISSION_BASED',
        canEditAll: false,
        editableFields: ['thresholdCount'],
      },
    };
    const client = fakeClient({ inventoryItem: async () => FULL, shopAccess: async () => access });
    renderScreen(<ProductDetailScreen />, { client });
    expect(await screen.findByTestId('product-set-alert')).toBeTruthy();
    expect(screen.queryByTestId('product-edit')).toBeNull();
    expect(screen.queryByTestId('product-change-price')).toBeNull();
  });

  it('sets and removes the low-stock alert from a sheet', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({
      inventoryItem: async () => FULL,
      setThreshold: async () => FULL,
      updateProduct: async () => FULL,
    });
    renderScreen(<ProductDetailScreen />, { client });
    fireEvent.click(await screen.findByTestId('product-set-alert'));
    const box = screen.getByTestId('product-alert-level-input') as HTMLInputElement;
    expect(box.value).toBe('20');
    fireEvent.change(box, { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('product-alert-save'));
    expect(screen.getByTestId('product-alert-level-error').textContent).toContain('1 or more');
    expect(client.setThreshold).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: '35' } });
    fireEvent.click(screen.getByTestId('product-alert-save'));
    await waitFor(() => expect(client.setThreshold).toHaveBeenCalledWith('lot-maggi', 35));
    await waitFor(() =>
      expect(screen.getByTestId('product-row-alert').textContent).toContain('At 35 or less'),
    );
    fireEvent.click(screen.getByTestId('product-set-alert'));
    fireEvent.click(screen.getByTestId('product-alert-remove'));
    await waitFor(() =>
      expect(client.updateProduct).toHaveBeenCalledWith('lot-maggi', {
        clearFields: ['thresholdCount'],
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('product-row-alert').textContent).toContain('Not set'),
    );
  });

  it('Add to bill puts one on the open bill, once, then offers the bill', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({
      inventoryItem: async () => FULL,
      createBill: async () => BILL,
      changeBill: async () => BILL,
    });
    renderScreen(<ProductDetailScreen />, { client });
    const add = await screen.findByTestId('product-add-to-bill');
    expect(screen.getByTestId('product-bar-text').textContent).toBe('170 in stock');
    expect(screen.getByTestId('product-bar-amount').textContent).toBe('₹\u00a014.00');
    fireEvent.click(add);
    fireEvent.click(add);
    fireEvent.click(await screen.findByTestId('product-open-bill'));
    expect(client.changeBill).toHaveBeenCalledTimes(1);
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'grocery',
      purchaseId: 'p1',
      items: [{ id: 'lot-maggi', quantity: 1 }],
    });
    expect(screen.getByTestId('product-bar-text').textContent).toBe('Added to the bill');
    expect(navigation.navigate).toHaveBeenCalledWith('Main', { screen: 'Sell' });
  });

  it('the button is never dead: sold out and a refusal are said under it', async () => {
    route.params = { item: { ...MAGGI, availableCount: 0 } };
    const client = fakeClient({ inventoryItem: async () => ({ ...FULL, currentCount: 0 }) });
    const first = renderScreen(<ProductDetailScreen />, { client });
    expect(screen.getByTestId('product-stock-chip').textContent).toBe('Sold out');
    fireEvent.click(await screen.findByTestId('product-add-to-bill'));
    expect(screen.getByTestId('product-bar').textContent).toContain('Sold out. Add stock first.');
    expect(client.createBill).not.toHaveBeenCalled();
    first.unmount();

    route.params = { item: MAGGI };
    const refusing = fakeClient({
      inventoryItem: async () => FULL,
      createBill: async () => BILL,
      changeBill: async () => {
        throw new ServerRefusal(
          400,
          'Cannot mix REGULAR and BASIC inventory items in a single cart',
        );
      },
    });
    renderScreen(<ProductDetailScreen />, { client: refusing });
    fireEvent.click(await screen.findByTestId('product-add-to-bill'));
    await waitFor(() =>
      expect(screen.getByTestId('product-bar').textContent).toContain(
        'Cannot mix REGULAR and BASIC inventory items in a single cart',
      ),
    );
  });

  it('opened by id (a Home low-stock row) it loads the batch; a failure offers Try again', async () => {
    route.params = { id: 'lot-maggi' };
    let fail = true;
    const client = fakeClient({
      inventoryItem: async () => {
        if (fail) throw new Error('offline');
        return FULL;
      },
    });
    renderScreen(<ProductDetailScreen />, { client });
    expect(await screen.findByTestId('product-error')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByTestId('product-error-action'));
    expect((await screen.findByTestId('product-name')).textContent).toBe('Maggi Noodles 70g');
    expect(client.inventoryItem).toHaveBeenCalledWith('lot-maggi');
  });

  it('a cafe’s ingredient has no Add to bill (dishes are sold from the menu)', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({ inventoryItem: async () => FULL });
    renderScreen(<ProductDetailScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    await screen.findByTestId('product-row-received');
    expect(screen.getByTestId('product-top-bar').textContent).toContain('Ingredient');
    expect(screen.queryByTestId('product-add-to-bill')).toBeNull();
  });
});
