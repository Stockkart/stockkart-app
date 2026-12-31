import { describe, expect, it } from 'vitest';

import type { FilterGroup, SearchFieldDef } from '../../api/searchCalls';
import {
  clearField,
  criteriaKey,
  daysValue,
  emptySearchState,
  fieldFilterCount,
  filterableFields,
  hasCriteria,
  numberBound,
  removeGroup,
  selectedValues,
  setExists,
  setRange,
  setWithinDays,
  toSearchRequest,
  toggleValue,
} from './searchState';

const field = (over: Partial<SearchFieldDef> & { key: string }): SearchFieldDef => ({
  label: over.key,
  group: 'product',
  type: 'text',
  ops: ['in', 'matches', 'exists'],
  facet: true,
  sortable: false,
  values: [],
  ...over,
});

describe('searchState', () => {
  it('ticking adds a value, ticking again removes it, and a filter never keeps zero values', () => {
    let filters: FilterGroup[] = [];
    filters = toggleValue(filters, 'companyName', 'Parle');
    filters = toggleValue(filters, 'companyName', 'HUL');
    expect(filters).toEqual([{ field: 'companyName', op: 'in', values: ['Parle', 'HUL'] }]);
    expect(selectedValues(filters, 'companyName')).toEqual(['Parle', 'HUL']);
    filters = toggleValue(filters, 'companyName', 'Parle');
    expect(selectedValues(filters, 'companyName')).toEqual(['HUL']);
    filters = toggleValue(filters, 'companyName', 'HUL');
    expect(filters).toEqual([]);
  });

  it('a date holds one of "next N days" or a from / to range, never both', () => {
    let filters = setWithinDays([], 'expiryDate', 90);
    expect(filters).toEqual([{ field: 'expiryDate', op: 'withinDays', values: ['90'] }]);
    filters = setRange(filters, 'expiryDate', '2027-01-01', null);
    expect(filters).toEqual([
      { field: 'expiryDate', op: 'between', values: [], from: '2027-01-01', to: null },
    ]);
    filters = setWithinDays(filters, 'expiryDate', 30);
    expect(filters.map((g) => g.op)).toEqual(['withinDays']);
    // Emptying both ends, or a day count below 1, removes the filter.
    expect(setRange(setRange([], 'currentCount', '5', '9'), 'currentCount', ' ', null)).toEqual([]);
    expect(setWithinDays(filters, 'expiryDate', 0)).toEqual([]);
    // The server refuses more than 3650 days.
    expect(setWithinDays([], 'expiryDate', 99999)[0].values).toEqual(['3650']);
  });

  it('"is filled in" sits beside the other filters of the field; clearing a field drops them all', () => {
    let filters = setExists(setWithinDays([], 'expiryDate', 30), 'expiryDate', true);
    expect(filters.map((g) => g.op)).toEqual(['withinDays', 'exists']);
    expect(fieldFilterCount(filters, 'expiryDate')).toBe(2);
    filters = setExists(filters, 'expiryDate', false);
    expect(filters.map((g) => g.op)).toEqual(['withinDays']);
    const two = toggleValue(filters, 'companyName', 'Parle');
    expect(clearField(two, 'expiryDate')).toEqual([
      { field: 'companyName', op: 'in', values: ['Parle'] },
    ]);
    expect(removeGroup(two, { field: 'companyName', op: 'in', values: ['Parle'] })).toEqual(
      filters,
    );
    expect(fieldFilterCount(toggleValue(two, 'companyName', 'HUL'), 'companyName')).toBe(2);
  });

  it('builds the request the web builds: text as a pattern, counts only when asked', () => {
    const state = {
      ...emptySearchState(),
      text: '  parle ',
      filters: [{ field: 'companyName', op: 'in' as const, values: ['Parle'] }],
      sort: 'expiryDate:asc',
    };
    expect(toSearchRequest(state, 'product-search', 2)).toEqual({
      text: 'parle',
      textMode: 'pattern',
      filters: state.filters,
      match: 'all',
      facets: [],
      sort: 'expiryDate:asc',
      page: 2,
      size: 20,
      includeZeroStock: false,
      surface: 'product-search',
    });
    const blank = toSearchRequest(emptySearchState(), 'ingredient-search', 0, ['a', 'b'], 1);
    expect(blank.text).toBeNull();
    expect(blank.textMode).toBeNull();
    expect(blank.facets).toEqual(['a', 'b']);
    expect(blank.size).toBe(1);
    // Never more counted fields than the server allows.
    expect(
      toSearchRequest(emptySearchState(), 'product-search', 0, '1234567'.split('')).facets,
    ).toHaveLength(6);
  });

  it('the reload key changes with the criteria and not with spaces around the text', () => {
    const a = emptySearchState();
    expect(criteriaKey({ ...a, text: 'x ' })).toBe(criteriaKey({ ...a, text: 'x' }));
    expect(criteriaKey({ ...a, includeZeroStock: true })).not.toBe(criteriaKey(a));
    expect(criteriaKey({ ...a, match: 'any' })).not.toBe(criteriaKey(a));
    expect(hasCriteria(a)).toBe(false);
    expect(hasCriteria({ ...a, includeZeroStock: true })).toBe(false);
    expect(hasCriteria({ ...a, text: 'x' })).toBe(true);
  });

  it('offers the fields that can be filtered, product fields first', () => {
    const fields = [
      field({ key: 'stockState', group: 'lot', type: 'enum', ops: ['in'] }),
      field({ key: 'vertical.ingredientType', group: 'vertical', type: 'enum', ops: ['in'] }),
      field({ key: 'companyName' }),
      field({ key: 'expiryDate', group: 'lot', type: 'date', ops: ['between'], facet: false }),
      field({ key: 'note', ops: ['matches'], facet: false }),
      field({ key: 'batchNo', group: 'lot', facet: false }),
    ];
    expect(filterableFields(fields).map((f) => f.key)).toEqual([
      'companyName',
      'stockState',
      'expiryDate',
      'batchNo',
      'vertical.ingredientType',
    ]);
  });

  it('reads typed numbers and day counts', () => {
    expect(numberBound(' 1,200.50 ')).toBe('1200.5');
    expect(numberBound('abc')).toBeNull();
    expect(numberBound('')).toBeNull();
    expect(daysValue('90')).toBe(90);
    expect(daysValue('0')).toBeNull();
    expect(daysValue('4000')).toBeNull();
    expect(daysValue('9.5')).toBeNull();
  });
});
