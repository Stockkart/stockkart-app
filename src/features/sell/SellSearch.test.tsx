import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import type { FacetValue, ProductSearchRequest } from '../../api/searchCalls';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { companyChips, sellSearchRequest } from './searchRequest';
import { SellScreen } from './SellScreen';

const lot = (id: string, name: string, companyName: string): InventoryItem => ({
  id,
  lotId: id,
  barcode: null,
  name,
  companyName,
  maximumRetailPrice: 30,
  priceToRetail: 28,
  currentCount: 10,
  availableCount: 10,
});
const PARLE = lot('p1', 'Parle-G 250g', 'Parle');
const MARIE = lot('b1', 'Marie Gold 250g', 'Britannia');
const TIGER = lot('b2', 'Tiger Biscuit', 'Britannia');

const COMPANIES: FacetValue[] = [
  { value: 'Parle', label: 'Parle', count: 1 },
  { value: 'Britannia', label: 'Britannia', count: 2 },
];

const page = (items: InventoryItem[], totalPages = 1, at = 0, total = items.length) => ({
  data: items,
  page: { page: at, size: 20, totalItems: total, totalPages },
  facets: at === 0 ? { companyName: COMPANIES } : {},
  appliedSort: 'expiryDate:asc',
});

describe('Sell search options', () => {
  it('the request is the desktop’s Scan & Sell search: in stock only, companies counted once', () => {
    expect(sellSearchRequest(' bis ', null, 0)).toEqual({
      text: 'bis',
      textMode: 'pattern',
      filters: [],
      match: 'all',
      facets: ['companyName'],
      sort: null,
      page: 0,
      size: 20,
      includeZeroStock: false,
      surface: 'scan-sell',
    });
    const more = sellSearchRequest('bis', 'Britannia', 1);
    expect(more.filters).toEqual([{ field: 'companyName', op: 'in', values: ['Britannia'] }]);
    expect(more.facets).toEqual([]);
  });

  it('offers the top five companies by count, and none when there is only one', () => {
    const many = 'abcdefg'.split('').map((c, i) => ({ value: c, label: c, count: i + 1 }));
    expect(companyChips(many).map((c) => c.value)).toEqual(['g', 'f', 'e', 'd', 'c']);
    expect(companyChips([{ value: 'a', label: 'a', count: 4 }])).toEqual([]);
    expect(companyChips([...COMPANIES, { value: 'x', label: 'x', count: 0 }])).toHaveLength(2);
  });

  it('a company chip narrows the matches; All brings them back', async () => {
    const client = fakeClient({
      searchProducts: async (request: ProductSearchRequest) =>
        request.filters.length > 0 ? page([MARIE, TIGER]) : page([PARLE, MARIE, TIGER]),
    });
    renderScreen(<SellScreen />, { client });
    // The counter screen has no chips until a search shows several companies.
    expect(screen.queryByTestId('sell-companies')).toBeNull();
    fireEvent.change(await screen.findByTestId('sell-search'), { target: { value: 'bis' } });
    expect(await screen.findByTestId('sell-result-p1')).toBeTruthy();
    // Most matches first, each with the server's count.
    expect(screen.getByTestId('sell-companies').textContent).toBe('AllBritannia 2Parle 1');
    fireEvent.click(screen.getByTestId('sell-companies-Britannia'));
    await waitFor(() =>
      expect(client.searchProducts).toHaveBeenLastCalledWith(
        sellSearchRequest('bis', 'Britannia', 0),
      ),
    );
    // The old matches leave before the new ones arrive, so wait for each.
    await waitFor(() => expect(screen.queryByTestId('sell-result-p1')).toBeNull());
    expect(await screen.findByTestId('sell-result-b2')).toBeTruthy();
    // The chips stay as they were, so another company is one tap away.
    expect(screen.getByTestId('sell-companies-Parle')).toBeTruthy();
    fireEvent.click(screen.getByTestId('sell-companies-__all'));
    expect(await screen.findByTestId('sell-result-p1')).toBeTruthy();
  });

  it('Show more loads the next page under the first', async () => {
    const client = fakeClient({
      searchProducts: async (request: ProductSearchRequest) =>
        request.page === 0 ? page([PARLE, MARIE], 2, 0, 3) : page([TIGER], 2, 1, 3),
    });
    renderScreen(<SellScreen />, { client });
    fireEvent.change(await screen.findByTestId('sell-search'), { target: { value: 'bis' } });
    const more = await screen.findByTestId('sell-more');
    expect(more.textContent).toContain('Show more (2 of 3)');
    fireEvent.click(more);
    expect(await screen.findByTestId('sell-result-b2')).toBeTruthy();
    expect(screen.getByTestId('sell-result-p1')).toBeTruthy();
    expect(screen.queryByTestId('sell-more')).toBeNull();
    expect(client.searchProducts).toHaveBeenLastCalledWith(sellSearchRequest('bis', null, 1));
  });
});
