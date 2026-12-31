import { describe, expect, it } from 'vitest';

import type { SearchFieldDef } from '../../api/searchCalls';
import {
  describeSort,
  fieldSummary,
  filterChipText,
  humanize,
  resultsLine,
  sortChoices,
} from './searchText';

const FIELDS: SearchFieldDef[] = [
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
      { value: 'SOLD_OUT', label: 'Sold out' },
    ],
  },
];

describe('searchText', () => {
  it('a chip says the field and what is asked of it in plain words', () => {
    const chip = (group: Parameters<typeof filterChipText>[0]) => filterChipText(group, FIELDS);
    expect(chip({ field: 'companyName', op: 'in', values: ['Parle'] })).toBe('Company: Parle');
    expect(chip({ field: 'companyName', op: 'in', values: ['Parle', 'HUL', 'ITC', 'Amul'] })).toBe(
      'Company: Parle, HUL + 2 more',
    );
    // An enum value shows its label, never the code.
    expect(chip({ field: 'stockState', op: 'in', values: ['SOLD_OUT'] })).toBe('Stock: Sold out');
    expect(chip({ field: 'expiryDate', op: 'withinDays', values: ['90'] })).toBe(
      'Expiry: next 90 days',
    );
    expect(chip({ field: 'expiryDate', op: 'withinDays', values: ['1'] })).toBe(
      'Expiry: next 1 day',
    );
    expect(
      chip({
        field: 'expiryDate',
        op: 'between',
        values: [],
        from: '2027-01-01',
        to: '2027-03-31',
      }),
    ).toBe('Expiry: 1\u00a0Jan\u00a02027 to 31\u00a0Mar\u00a02027');
    expect(chip({ field: 'expiryDate', op: 'between', values: [], from: '2027-01-01' })).toBe(
      'Expiry: from 1\u00a0Jan\u00a02027',
    );
    expect(chip({ field: 'expiryDate', op: 'between', values: [], to: '2027-03-31' })).toBe(
      'Expiry: up to 31\u00a0Mar\u00a02027',
    );
    expect(chip({ field: 'currentCount', op: 'between', values: [], from: '5', to: '20' })).toBe(
      'Current stock: 5 to 20',
    );
    expect(chip({ field: 'currentCount', op: 'between', values: [], from: '5' })).toBe(
      'Current stock: 5 or more',
    );
    expect(chip({ field: 'currentCount', op: 'between', values: [], to: '20' })).toBe(
      'Current stock: 20 or less',
    );
    expect(chip({ field: 'expiryDate', op: 'exists', values: [] })).toBe('Expiry: filled in');
    // A field the catalog does not name still reads as words.
    expect(chip({ field: 'vertical.brandName', op: 'in', values: ['Nike'] })).toBe(
      'Brand name: Nike',
    );
    expect(humanize('sell_direct')).toBe('Sell direct');
  });

  it('a field’s row in the filter list sums up its filters', () => {
    const filters = [
      { field: 'expiryDate', op: 'withinDays' as const, values: ['30'] },
      { field: 'expiryDate', op: 'exists' as const, values: [] },
      { field: 'companyName', op: 'in' as const, values: ['Parle'] },
    ];
    expect(fieldSummary(filters, 'expiryDate', FIELDS)).toBe('next 30 days; filled in');
    expect(fieldSummary(filters, 'currentCount', FIELDS)).toBeNull();
  });

  it('names a sort by its field and direction in words', () => {
    expect(describeSort('expiryDate:asc', FIELDS)).toBe('Expiry, soonest first');
    expect(describeSort('expiryDate:desc', FIELDS)).toBe('Expiry, latest first');
    expect(describeSort('currentCount:desc', FIELDS)).toBe('Current stock, high to low');
    expect(describeSort('companyName', FIELDS)).toBe('Company, A to Z');
    expect(describeSort('gone:asc', FIELDS)).toBe('Usual order');
  });

  it('offers the usual order, then every sortable field both ways', () => {
    const choices = sortChoices(FIELDS, 'expiryDate:asc');
    expect(choices[0]).toEqual({
      value: 'default',
      label: 'Usual order',
      line: 'Expiry, soonest first',
    });
    expect(choices.map((c) => c.value).slice(1)).toEqual([
      'companyName:asc',
      'companyName:desc',
      'expiryDate:asc',
      'expiryDate:desc',
      'currentCount:asc',
      'currentCount:desc',
    ]);
  });

  it('counts the results in batches', () => {
    expect(resultsLine(1)).toBe('1 batch');
    expect(resultsLine(1240)).toBe('1,240 batches');
  });
});
