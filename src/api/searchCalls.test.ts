import { describe, expect, it } from 'vitest';

import { createShopClient } from './shopClient';
import type { ProductSearchRequest } from './searchCalls';
import type { Transport } from './transport';

interface Sent {
  method: string;
  url: string;
  body: unknown;
}

function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const transport: Transport = {
    async send<T>(method: string, url: string, _headers: Record<string, string>, body: unknown) {
      const call = { method, url: url.replace('https://api.test/api/v1', ''), body };
      sent.push(call);
      return answer(call) as T;
    },
  };
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => 'tok',
    shopId: () => 's1',
    onSessionEnded: () => undefined,
  });
  return { client, sent };
}

const REQUEST: ProductSearchRequest = {
  text: 'parle',
  textMode: 'pattern',
  filters: [{ field: 'companyName', op: 'in', values: ['Parle'] }],
  match: 'all',
  facets: ['companyName'],
  sort: null,
  page: 0,
  size: 20,
  includeZeroStock: false,
  surface: 'product-search',
};

describe('search calls', () => {
  it('posts the search as built and fills what a thin answer leaves out', async () => {
    const { client, sent } = setup(() => ({ data: [{ id: 'a' }] }));
    const answer = await client.searchProducts(REQUEST);
    expect(sent[0]).toEqual({ method: 'POST', url: '/inventory/search', body: REQUEST });
    expect(answer).toEqual({
      data: [{ id: 'a' }],
      page: { page: 0, size: 20, totalItems: 0, totalPages: 0 },
      facets: {},
      appliedSort: null,
    });
  });

  it('an empty answer is an empty page', async () => {
    const { client } = setup(() => null);
    expect((await client.searchProducts(REQUEST)).data).toEqual([]);
    expect(await client.searchFields()).toEqual({ fields: [], defaultSort: null });
    expect(await client.searchValues('companyName', '')).toEqual([]);
  });

  it('reads the field catalog, with no values as an empty list', async () => {
    const { client, sent } = setup(() => ({
      fields: [{ key: 'companyName', label: 'Company', type: 'text', values: null }],
      defaultSort: 'expiryDate:asc',
    }));
    const catalog = await client.searchFields();
    expect(sent[0]).toMatchObject({ method: 'GET', url: '/inventory/search/fields' });
    expect(catalog.defaultSort).toBe('expiryDate:asc');
    expect(catalog.fields[0].values).toEqual([]);
  });

  it('asks for a field’s values with the typed text escaped and the server’s limit', async () => {
    const { client, sent } = setup(() => ['Parle', 'Parle Agro']);
    expect(await client.searchValues('companyName', ' par & co ')).toEqual(['Parle', 'Parle Agro']);
    await client.searchValues('vertical.ingredientType', '');
    expect(sent.map((s) => s.url)).toEqual([
      '/inventory/search/values?field=companyName&q=par%20%26%20co&limit=20',
      '/inventory/search/values?field=vertical.ingredientType&limit=20',
    ]);
  });

  it('saves product details with PUT and keeps the batch id on the answer', async () => {
    const { client, sent } = setup(() => ({ lotId: 'LOT-1', name: 'New name' }));
    const saved = await client.updateProduct('lot/1', { name: 'New name', clearFields: ['hsn'] });
    expect(sent[0]).toEqual({
      method: 'PUT',
      url: '/inventory/lot%2F1',
      body: { name: 'New name', clearFields: ['hsn'] },
    });
    expect(saved).toMatchObject({ id: 'lot/1', lotId: 'LOT-1', name: 'New name' });
  });
});
