import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import type { ProductSearchRequest, SearchFieldCatalog } from '../../api/searchCalls';
import { ServerRefusal } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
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
  maximumRetailPrice: 30,
  priceToRetail: 28,
  batchNo: 'B7',
};

const CATALOG: SearchFieldCatalog = {
  defaultSort: 'expiryDate:asc',
  fields: [
    {
      key: 'companyName',
      label: 'Company',
      group: 'product',
      type: 'text',
      ops: ['in', 'matches', 'exists'],
      facet: true,
      sortable: true,
      values: [],
    },
    {
      key: 'expiryDate',
      label: 'Expiry',
      group: 'lot',
      type: 'date',
      ops: ['between', 'withinDays', 'exists'],
      facet: false,
      sortable: true,
      values: [],
    },
    {
      key: 'currentCount',
      label: 'Current stock',
      group: 'lot',
      type: 'number',
      ops: ['between', 'exists'],
      facet: false,
      sortable: true,
      values: [],
    },
    {
      key: 'stockState',
      label: 'Stock',
      group: 'lot',
      type: 'enum',
      ops: ['in'],
      facet: true,
      sortable: false,
      values: [
        { value: 'IN_STOCK', label: 'In stock' },
        { value: 'LOW_STOCK', label: 'Low stock' },
        { value: 'SOLD_OUT', label: 'Sold out' },
      ],
    },
  ],
};

const found = (items: InventoryItem[], totalPages = 1, facets = {}) => ({
  data: items,
  page: { page: 0, size: 20, totalItems: items.length, totalPages },
  facets,
  appliedSort: 'expiryDate:asc',
});

/** Answers like the server: counts when asked, rows narrowed by the text and the company filter. */
function searching(items: InventoryItem[] = [MAGGI, SALT]) {
  return async (request: ProductSearchRequest) => {
    if (request.facets.length > 0) {
      return found([], 1, {
        companyName: [
          { value: 'Nestle', label: 'Nestle', count: 1 },
          { value: 'Tata', label: 'Tata', count: 1 },
        ],
        stockState: [
          { value: 'IN_STOCK', label: 'In stock', count: 2 },
          { value: 'LOW_STOCK', label: 'Low stock', count: 0 },
        ],
      });
    }
    const company = request.filters.find((g) => g.field === 'companyName')?.values ?? null;
    const text = (request.text ?? '').toLowerCase();
    return found(
      items.filter(
        (item) =>
          (item.name ?? '').toLowerCase().includes(text) &&
          (!company || company.includes(item.companyName ?? '')),
      ),
    );
  };
}

const lastSearch = (client: ReturnType<typeof fakeClient>): ProductSearchRequest =>
  client.searchProducts.mock.calls.filter((c) => c[0].size !== 1).at(-1)?.[0];

describe('ProductsScreen', () => {
  it('opens with the batches in stock; typing narrows the list; a row opens the product', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, { client });
    expect(await screen.findByTestId('products-row-lot-maggi')).toBeTruthy();
    // The desktop's default search: everything in stock, the shop's usual order, the first page.
    expect(client.searchProducts).toHaveBeenCalledWith({
      text: null,
      textMode: null,
      filters: [],
      match: 'all',
      facets: [],
      sort: null,
      page: 0,
      size: 20,
      includeZeroStock: false,
      surface: 'product-search',
    });
    // One tidy row: name, then company, batch and stock, with the price as the row's amount.
    expect(screen.getByTestId('products-row-lot-salt-line').textContent).toBe(
      'Tata\u00a0· Batch B7\u00a0· 170 in stock',
    );
    expect(screen.getByTestId('products-row-lot-salt-amount').textContent).toBe('₹\u00a028.00');
    expect(screen.getByTestId('products-row-lot-salt').textContent).toContain('MRP ₹\u00a030.00');
    expect(screen.getByTestId('products-total').textContent).toBe('2 batches');
    // The row under the search box starts with Add filter and the sort only.
    expect(screen.getByTestId('products-filters').textContent).toBe('Add filterSort: Usual order');
    expect(screen.queryByTestId('products-chips')).toBeNull();
    fireEvent.change(screen.getByTestId('products-search'), { target: { value: 'salt' } });
    await waitFor(() => expect(screen.queryByTestId('products-row-lot-maggi')).toBeNull());
    expect(lastSearch(client).text).toBe('salt');
    fireEvent.click(screen.getByTestId('products-row-lot-salt'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProductDetail', { item: SALT });
  });

  it('adds a filter in a sheet with the server’s counts, shows it as a chip, and removes it', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, { client });
    await screen.findByTestId('products-row-lot-maggi');
    fireEvent.click(screen.getByTestId('products-filter'));
    // Step one: every field the shop can filter on.
    expect(screen.getByTestId('filter-sheet-title').textContent).toBe('Filters');
    expect(screen.getByTestId('filter-field-expiryDate')).toBeTruthy();
    fireEvent.click(screen.getByTestId('filter-field-companyName'));
    // Step two: that one field, its values with counts.
    expect(screen.getByTestId('filter-sheet-title').textContent).toBe('Company');
    const tata = await screen.findByTestId('filter-value-Tata');
    expect(tata.textContent).toBe('Tata1');
    // The counts are asked for this field only, one row, under the search on screen.
    expect(client.searchProducts).toHaveBeenCalledWith(
      expect.objectContaining({ facets: ['companyName'], size: 1, filters: [] }),
    );
    fireEvent.click(tata);
    // Nothing is searched until Show results.
    expect(lastSearch(client).filters).toEqual([]);
    fireEvent.click(screen.getByTestId('filter-apply'));
    await waitFor(() => expect(screen.queryByTestId('products-row-lot-maggi')).toBeNull());
    expect(lastSearch(client).filters).toEqual([
      { field: 'companyName', op: 'in', values: ['Tata'] },
    ]);
    expect(screen.getByTestId('products-chip-0').textContent).toBe('Company: Tata');
    // The chip opens its own filter again; its × removes it.
    fireEvent.click(screen.getByTestId('products-chip-0'));
    expect(screen.getByTestId('filter-sheet-title').textContent).toBe('Company');
    fireEvent.click(screen.getByTestId('filter-sheet-close'));
    fireEvent.click(screen.getByTestId('products-chip-0-remove'));
    expect(await screen.findByTestId('products-row-lot-maggi')).toBeTruthy();
    expect(screen.queryByTestId('products-chip-0')).toBeNull();
  });

  it('typing in a text filter asks the server for matching values', async () => {
    const client = fakeClient({
      searchProducts: searching(),
      searchFields: async () => CATALOG,
      searchValues: async (_field: string, q: string) =>
        q === 'par' ? ['Parle', 'Parle Agro'] : [],
    });
    renderScreen(<ProductsScreen />, { client });
    await screen.findByTestId('products-row-lot-maggi');
    fireEvent.click(screen.getByTestId('products-filter'));
    fireEvent.click(screen.getByTestId('filter-field-companyName'));
    await screen.findByTestId('filter-value-Tata');
    fireEvent.change(screen.getByTestId('filter-find'), { target: { value: 'par' } });
    fireEvent.click(await screen.findByTestId('filter-value-Parle Agro'));
    expect(client.searchValues).toHaveBeenCalledWith('companyName', 'par');
    expect(screen.queryByTestId('filter-value-Tata')).toBeNull();
    fireEvent.click(screen.getByTestId('filter-apply'));
    await waitFor(() =>
      expect(lastSearch(client).filters).toEqual([
        { field: 'companyName', op: 'in', values: ['Parle Agro'] },
      ]),
    );
  });

  it('filters a date by "next 30 days" and a number by at least / at most; two filters can match any', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, { client });
    await screen.findByTestId('products-row-lot-maggi');
    fireEvent.click(screen.getByTestId('products-filter'));
    fireEvent.click(screen.getByTestId('filter-field-expiryDate'));
    fireEvent.click(screen.getByTestId('filter-next-30'));
    // "Add another filter" goes back to the list, where the field shows what is chosen.
    fireEvent.click(screen.getByTestId('filter-more'));
    expect(screen.getByTestId('filter-field-expiryDate').textContent).toContain('next 30 days');
    fireEvent.click(screen.getByTestId('filter-field-currentCount'));
    fireEvent.change(screen.getByTestId('filter-min-input'), { target: { value: '5' } });
    fireEvent.change(screen.getByTestId('filter-max-input'), { target: { value: '2' } });
    expect(screen.getByTestId('filter-max-error').textContent).toContain('At least');
    fireEvent.change(screen.getByTestId('filter-max-input'), { target: { value: '20' } });
    fireEvent.click(screen.getByTestId('filter-apply'));
    await waitFor(() =>
      expect(lastSearch(client).filters).toEqual([
        { field: 'expiryDate', op: 'withinDays', values: ['30'] },
        { field: 'currentCount', op: 'between', values: [], from: '5', to: '20' },
      ]),
    );
    expect(screen.getByTestId('products-chip-0').textContent).toBe('Expiry: next 30 days');
    expect(screen.getByTestId('products-chip-1').textContent).toBe('Current stock: 5 to 20');
    // With two filters the row offers how they combine.
    fireEvent.click(screen.getByTestId('products-match'));
    fireEvent.click(screen.getByTestId('products-match-sheet-option-any'));
    await waitFor(() => expect(lastSearch(client).match).toBe('any'));
    expect(screen.getByTestId('products-match').textContent).toBe('Match any filter');
  });

  it('sorts by any sortable field from the sort pill', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, { client });
    await screen.findByTestId('products-row-lot-maggi');
    fireEvent.click(screen.getByTestId('products-sort'));
    expect(screen.getByTestId('products-sort-sheet-option-default').textContent).toContain(
      'Expiry, soonest first',
    );
    fireEvent.click(screen.getByTestId('products-sort-sheet-option-currentCount:desc'));
    await waitFor(() => expect(lastSearch(client).sort).toBe('currentCount:desc'));
    expect(screen.getByTestId('products-sort').textContent).toBe(
      'Sort: Current stock, high to low',
    );
  });

  it('sold-out batches are hidden until asked for, and a search with no match offers them', async () => {
    const client = fakeClient({
      searchProducts: async (request: ProductSearchRequest) =>
        found(request.includeZeroStock ? [SALT] : []),
      searchFields: async () => CATALOG,
    });
    renderScreen(<ProductsScreen />, { client });
    // Nothing in stock: the shop is told how to start, and can look at sold-out batches.
    expect(await screen.findByTestId('products-empty')).toBeTruthy();
    fireEvent.click(screen.getByTestId('products-empty-add'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.change(screen.getByTestId('products-search'), { target: { value: 'salt' } });
    expect(await screen.findByTestId('products-none')).toBeTruthy();
    fireEvent.click(screen.getByTestId('products-show-sold-out'));
    expect(await screen.findByTestId('products-row-lot-salt')).toBeTruthy();
    expect(lastSearch(client).includeZeroStock).toBe(true);
    // It shows as a chip that turns it off again.
    fireEvent.click(screen.getByTestId('products-chip-zero-remove'));
    expect(await screen.findByTestId('products-none')).toBeTruthy();
  });

  it('the sold-out switch is also the first row of the filter sheet; Clear all empties it', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, { client });
    await screen.findByTestId('products-row-lot-maggi');
    fireEvent.click(screen.getByTestId('products-filter'));
    expect(screen.queryByTestId('filter-clear')).toBeNull();
    fireEvent.click(screen.getByTestId('filter-sold-out'));
    fireEvent.click(screen.getByTestId('filter-clear'));
    fireEvent.click(screen.getByTestId('filter-sold-out'));
    fireEvent.click(screen.getByTestId('filter-apply'));
    await waitFor(() => expect(lastSearch(client).includeZeroStock).toBe(true));
    expect(screen.getByTestId('products-chip-zero').textContent).toBe('Sold-out too');
  });

  it('still searches when the filter catalog cannot be read, and shows a failed search with Try again', async () => {
    let fail = false;
    const client = fakeClient({
      searchProducts: async () => {
        if (fail) throw new ServerRefusal(400, 'size must be between 1 and 200');
        return found([MAGGI]);
      },
      searchFields: async () => {
        throw new ServerRefusal(500, 'boom');
      },
    });
    renderScreen(<ProductsScreen />, { client });
    expect(await screen.findByTestId('products-row-lot-maggi')).toBeTruthy();
    expect(screen.queryByTestId('products-filters')).toBeNull();
    fail = true;
    fireEvent.change(screen.getByTestId('products-search'), { target: { value: 'x' } });
    expect((await screen.findByTestId('products-error')).textContent).toContain(
      'size must be between 1 and 200',
    );
  });

  it('a cafe sees Ingredients, searched as the ingredient surface', async () => {
    const client = fakeClient({ searchProducts: searching(), searchFields: async () => CATALOG });
    renderScreen(<ProductsScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    await screen.findByTestId('products-row-lot-maggi');
    expect(screen.getByTestId('products').textContent).toContain('Ingredients');
    expect(screen.getByTestId('products').textContent).not.toContain('Products');
    expect(lastSearch(client).surface).toBe('ingredient-search');
    expect((screen.getByTestId('products-search') as HTMLInputElement).placeholder).toBe(
      'Name or barcode',
    );
  });
});
