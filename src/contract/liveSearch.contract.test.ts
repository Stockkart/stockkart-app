/**
 * Live contract test for "Parity: search and products": builds every request with the app's own
 * code (`searchState`, `SellSearch`, `productEdit`, `shopClient`) and sends it to a real
 * inventory-api, so a field name, operator or shape the server does not take fails here rather
 * than on a phone. Skipped unless `SHOP_CONTRACT_URL` is set:
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract/liveSearch.contract.test.ts
 *
 * It changes one batch's location, description and alert level and puts them back: point it at a
 * throwaway stack only.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import type { InventoryItem } from '../api/contracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import type { SearchFieldCatalog } from '../api/searchCalls';
import { createTransport, isServerRefusal } from '../api/transport';
import {
  canEditDetails,
  canSetAlert,
  editableCoreFields,
  editableExtraFields,
  extraValue,
  productChanges,
  productFormOf,
} from '../features/products/productEdit';
import {
  emptySearchState,
  filterableFields,
  setExists,
  setRange,
  setWithinDays,
  toSearchRequest,
  toggleValue,
  type SearchState,
} from '../features/products/searchState';
import { sortChoices } from '../features/products/searchText';
import { sellSearchRequest } from '../features/sell/searchRequest';
import { addDays, todayIst } from '../lib/today';
import { isRegistrationField } from '@stockkart/shop-rules';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the search and product requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  let catalog: SearchFieldCatalog;
  let first: InventoryItem;

  const search = (state: Partial<SearchState>, facets: string[] = [], size = 20) =>
    client.searchProducts(
      toSearchRequest({ ...emptySearchState(), ...state }, 'product-search', 0, facets, size),
    );

  beforeAll(async () => {
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
    catalog = await client.searchFields();
    const page = await search({});
    first = page.data[0];
  });

  it('the catalog names the fields the phone filters and sorts on', () => {
    const keys = catalog.fields.map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['productName', 'companyName', 'stockState']));
    for (const field of catalog.fields) {
      expect(typeof field.label).toBe('string');
      expect(['text', 'number', 'date', 'enum']).toContain(field.type);
      expect(Array.isArray(field.ops)).toBe(true);
      expect(Array.isArray(field.values)).toBe(true);
      if (field.type === 'enum') expect(field.values.length).toBeGreaterThan(0);
    }
    expect(filterableFields(catalog.fields).length).toBeGreaterThan(0);
  });

  it('the default search lists batches in stock with the fields a row and the detail read', async () => {
    const page = await search({});
    expect(page.page.totalItems).toBeGreaterThan(0);
    expect(page.page.size).toBe(20);
    expect(typeof page.appliedSort === 'string' || page.appliedSort === null).toBe(true);
    expect(typeof first.id).toBe('string');
    expect(first).toHaveProperty('name');
    expect(first).toHaveProperty('currentCount');
    expect(first).toHaveProperty('priceToRetail');
    expect(first).toHaveProperty('thresholdCount');
    // Sold-out batches are left out unless asked for.
    for (const row of page.data) expect(row.currentCount ?? 0).toBeGreaterThan(0);
    const withSoldOut = await search({ includeZeroStock: true });
    expect(withSoldOut.page.totalItems).toBeGreaterThanOrEqual(page.page.totalItems);
  });

  it('counts every countable field, one at a time as the filter sheet asks', async () => {
    for (const field of catalog.fields.filter((f) => f.facet)) {
      const answer = await search({}, [field.key], 1);
      const counts = answer.facets[field.key];
      expect(Array.isArray(counts), field.key).toBe(true);
      for (const value of counts) {
        expect(typeof value.value, field.key).toBe('string');
        expect(typeof value.count, field.key).toBe('number');
      }
    }
  });

  it('takes every kind of filter the sheet can build on every field', async () => {
    const today = todayIst();
    for (const field of filterableFields(catalog.fields)) {
      if (field.type === 'enum') {
        for (const value of field.values) {
          const answer = await search({ filters: toggleValue([], field.key, value.value) });
          expect(answer.page.totalItems, `${field.key}=${value.value}`).toBeGreaterThanOrEqual(0);
        }
      } else if (field.type === 'text') {
        const values = await client.searchValues(field.key, '');
        expect(Array.isArray(values), field.key).toBe(true);
        const picked = values[0] ?? 'nothing-has-this-value';
        const answer = await search({ filters: toggleValue([], field.key, picked) });
        if (values[0]) expect(answer.page.totalItems, field.key).toBeGreaterThan(0);
      } else if (field.type === 'date') {
        if (field.ops.includes('withinDays')) {
          await search({ filters: setWithinDays([], field.key, 90) });
        }
        if (field.ops.includes('between')) {
          await search({ filters: setRange([], field.key, addDays(today, -30), today) });
          await search({ filters: setRange([], field.key, today, null) });
          await search({ filters: setRange([], field.key, null, today) });
        }
      } else if (field.ops.includes('between')) {
        const some = await search({ filters: setRange([], field.key, '1', '100000') });
        expect(some.page.totalItems, field.key).toBeGreaterThan(0);
        await search({ filters: setRange([], field.key, '5', null) });
        await search({ filters: setRange([], field.key, null, '5') });
      }
      if (field.ops.includes('exists')) {
        await search({ filters: setExists([], field.key, true) });
      }
    }
  });

  it('a company filter narrows the rows, keeps the other companies in the counts, and combines with "any"', async () => {
    const all = await search({}, ['companyName'], 1);
    const company = all.facets.companyName?.[0];
    expect(company).toBeTruthy();
    if (!company) return;
    const filters = toggleValue([], 'companyName', company.value);
    const narrowed = await search({ filters }, ['companyName']);
    expect(narrowed.page.totalItems).toBe(company.count);
    for (const row of narrowed.data) expect(row.companyName).toBe(company.value);
    // The field's own filter is left out of its counts, so the list still offers the others.
    expect(narrowed.facets.companyName.length).toBe(all.facets.companyName.length);
    const any = await search({
      filters: setRange(filters, 'currentCount', '1', null),
      match: 'any',
    });
    expect(any.page.totalItems).toBeGreaterThanOrEqual(narrowed.page.totalItems);
  });

  it('sorts by every choice of the sort sheet', async () => {
    for (const choice of sortChoices(catalog.fields, catalog.defaultSort)) {
      if (choice.value === 'default') continue;
      const answer = await search({ sort: choice.value }, [], 5);
      expect(answer.appliedSort, choice.value).toBe(choice.value);
    }
    expect((await search({})).appliedSort).toBe(catalog.defaultSort);
  });

  it('text is a pattern, never a regex: brackets and stars do not break the search', async () => {
    const word = (first.name ?? 'a').split(' ')[0];
    expect((await search({ text: word })).page.totalItems).toBeGreaterThan(0);
    await search({ text: 'a(b[c' });
    await search({ text: `${word.slice(0, 2)}*` });
    const cafe = await client.searchProducts(
      toSearchRequest(emptySearchState(), 'ingredient-search', 0),
    );
    expect(Array.isArray(cafe.data)).toBe(true);
  });

  it('suggests values for the Find box', async () => {
    const companies = await client.searchValues('companyName', '');
    expect(companies.length).toBeGreaterThan(0);
    const typed = await client.searchValues('companyName', companies[0].slice(0, 2));
    expect(typed).toContain(companies[0]);
    expect(await client.searchValues('companyName', 'zzzz-no-such')).toEqual([]);
    // A field that is not text is refused, so the sheet never asks for one.
    await expect(client.searchValues('currentCount', '')).rejects.toSatisfy(isServerRefusal);
  });

  it('the Sell search asks for in-stock matches with the companies counted, then one company', async () => {
    const word = (first.name ?? 'a').slice(0, 3);
    const answer = await client.searchProducts(sellSearchRequest(word, null, 0));
    expect(answer.page.totalItems).toBeGreaterThan(0);
    expect(Array.isArray(answer.facets.companyName)).toBe(true);
    const company = answer.facets.companyName[0];
    const one = await client.searchProducts(sellSearchRequest(word, company.value, 0));
    expect(one.page.totalItems).toBe(company.count);
    const next = await client.searchProducts(sellSearchRequest(word, null, 1));
    expect(next.facets).toEqual({});
  });

  it('other batches of a product are found by its exact name, sold-out ones included', async () => {
    const answer = await client.searchProducts({
      ...toSearchRequest({ ...emptySearchState(), includeZeroStock: true }, 'product-search', 0),
      filters: [{ field: 'productName', op: 'in', values: [first.name ?? ''] }],
    });
    expect(answer.data.map((row) => row.id)).toContain(first.id);
    for (const row of answer.data) expect(row.name).toBe(first.name);
  });

  it('the full batch has what the detail shows, and the owner may edit it', async () => {
    const full = await client.inventoryItem(first.id);
    for (const key of ['receivedCount', 'soldCount', 'thresholdCount', 'purchaseDate', 'hsn']) {
      expect(full, key).toHaveProperty(key);
    }
    const access = await client.shopAccess();
    expect(access.productSearch).toBeTruthy();
    expect(canEditDetails(access, [])).toBe(true);
    expect(canSetAlert(access)).toBe(true);
  });

  it('saves changed details, clears an emptied one, and puts the batch back', async () => {
    const access = await client.shopAccess();
    const core = editableCoreFields(access);
    const before = { ...(await client.inventoryItem(first.id)), id: first.id };
    const form = {
      ...productFormOf(before, []),
      location: 'Rack P7',
      description: 'Parity contract',
    };
    const change = productChanges(before, form, core, []);
    expect(change.problems).toEqual({});
    const saved = await client.updateProduct(first.id, change.update);
    expect(saved.id).toBe(first.id);
    expect(saved.location).toBe('Rack P7');
    expect(saved.description).toBe('Parity contract');
    // The batch is still the same product for a search by name.
    expect(saved.name).toBe(before.name);

    const back = productChanges(saved, productFormOf(before, []), core, []);
    const restored = await client.updateProduct(first.id, back.update);
    expect(restored.location ?? null).toBe(before.location ?? null);
    expect(restored.description ?? null).toBe(before.description ?? null);
  });

  it('sets the alert level and removes it', async () => {
    const before = await client.inventoryItem(first.id);
    const set = await client.setThreshold(first.id, 7);
    expect(set.thresholdCount).toBe(7);
    const cleared = await client.updateProduct(first.id, { clearFields: ['thresholdCount'] });
    expect(cleared.thresholdCount ?? null).toBeNull();
    if (before.thresholdCount != null) {
      const again = await client.setThreshold(first.id, before.thresholdCount);
      expect(again.thresholdCount).toBe(before.thresholdCount);
    }
  });

  it('saves one of the shop’s own fields in the vertical bag and puts it back', async () => {
    const [access, schema] = await Promise.all([client.shopAccess(), client.shopSchemaFull()]);
    const extras = editableExtraFields(
      access,
      (schema.entities?.inventory?.fields ?? []).filter(isRegistrationField),
    );
    const before = { ...(await client.inventoryItem(first.id)), id: first.id };
    for (const field of extras) {
      const now = extraValue(before, field);
      // Only a field that has a value: it can be put back (one without cannot be emptied again).
      if (now === '') continue;
      // A value the field takes that is not the one it has: another choice, text, or a later day.
      const next =
        field.type === 'enum'
          ? (field.values ?? []).find((v) => v !== now)
          : field.type === 'date'
          ? addDays(todayIst(), 400)
          : field.type === 'number'
          ? undefined
          : `${now || 'P'}7`;
      if (next === undefined) continue;
      const change = productChanges(before, { [field.key]: next }, [], [field]);
      expect(change.problems, field.key).toEqual({});
      const saved = await client.updateProduct(first.id, change.update);
      try {
        expect(extraValue(saved, field), field.key).toBe(next);
        if (!field.required) {
          // The server keeps the stored value for a null in the bag, which is why the form does
          // not offer to empty one of these fields.
          const kept = await client.updateProduct(first.id, {
            verticalFields: { [field.key]: null },
          });
          expect(extraValue(kept, field), field.key).toBe(next);
        }
      } finally {
        const back = productChanges(saved, { [field.key]: now }, [], [field]);
        const restored = await client.updateProduct(first.id, back.update);
        expect(extraValue(restored, field), field.key).toBe(now);
      }
    }
  });

  it('refuses a wrong HSN in words the form can show', async () => {
    await expect(client.updateProduct(first.id, { hsn: '12345' })).rejects.toSatisfy(
      (error) => isServerRefusal(error) && error.message.length > 0,
    );
  });
});
