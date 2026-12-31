import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { ProductDetailScreen } from './ProductDetailScreen';
import { ProductsScreen } from './ProductsScreen';

const MAGGI: InventoryItem = {
  id: 'lot-maggi',
  lotId: 'LOT-1',
  barcode: null,
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  priceToRetail: 14,
  currentCount: 170,
  availableCount: 170,
};
const SALT: InventoryItem = {
  ...MAGGI,
  id: 'lot-salt',
  name: 'Tata Salt 1kg',
  companyName: 'Tata',
};

const found = (items: InventoryItem[], totalPages = 1) => ({
  data: items,
  page: { page: 0, size: 20, totalItems: items.length, totalPages },
});

describe('ProductsScreen', () => {
  it('opens with the products, not an empty hint; typing narrows the list', async () => {
    const client = fakeClient({
      search: async (text: string) => (text === '' ? found([MAGGI, SALT]) : found([SALT])),
    });
    renderScreen(<ProductsScreen />, { client, bill: false });
    expect(await screen.findByTestId('products-row-lot-maggi')).toBeTruthy();
    expect(client.search).toHaveBeenCalledWith('', 'product-search', 0);
    // One tidy row: name, then company and stock, with the price as the row's amount.
    const row = screen.getByTestId('products-row-lot-salt');
    expect(screen.getByTestId('products-row-lot-salt-line').textContent).toBe(
      'Tata\u00a0· 170 in stock',
    );
    expect(screen.getByTestId('products-row-lot-salt-amount').textContent).toBe('₹\u00a014.00');
    fireEvent.change(screen.getByTestId('products-search'), { target: { value: 'salt' } });
    await waitFor(() => expect(client.search).toHaveBeenCalledWith('salt', 'product-search', 0));
    await waitFor(() => expect(screen.queryByTestId('products-row-lot-maggi')).toBeNull());
    fireEvent.click(row.isConnected ? row : screen.getByTestId('products-row-lot-salt'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProductDetail', { item: SALT });
  });

  it('a shop with no products is told how to start; a search with no match says so', async () => {
    const client = fakeClient({ search: async () => found([]) });
    renderScreen(<ProductsScreen />, { client, bill: false });
    expect(await screen.findByTestId('products-empty')).toBeTruthy();
    fireEvent.click(screen.getByTestId('products-empty-add'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.change(screen.getByTestId('products-search'), { target: { value: 'zzz' } });
    expect(await screen.findByTestId('products-none')).toBeTruthy();
  });
});

describe('ProductDetailScreen', () => {
  it('keeps the name out of the top bar and links to the phone screens', async () => {
    route.params = { item: MAGGI };
    const client = fakeClient({ inventoryItem: async () => MAGGI });
    renderScreen(<ProductDetailScreen />, { client, bill: false });
    expect(screen.getByTestId('product-top-bar').textContent).toContain('Product');
    expect(screen.getByTestId('product-top-bar').textContent).not.toContain('Maggi');
    expect(screen.getByTestId('product-name').textContent).toBe('Maggi Noodles 70g');
    expect(screen.getByTestId('product').textContent).not.toContain('computer');
    fireEvent.click(screen.getByTestId('product-add-stock'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.click(screen.getByTestId('product-change-price'));
    expect(navigation.navigate).toHaveBeenCalledWith('PriceEdit', { item: MAGGI });
  });
});
