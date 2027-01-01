import { describe, expect, it } from 'vitest';

import {
  boxNumber,
  cleanTableName,
  MAX_TABLES_AT_ONCE,
  namesPreview,
  nextTableNumber,
  tableRange,
  takenNames,
  tooManyTables,
} from './tableNames';

// The first three blocks are the web's `tableNames.test.ts` cases.
describe('nextTableNumber', () => {
  it('is one above the highest name with the prefix, case ignored', () => {
    expect(nextTableNumber(['T1', 'T2', 't12', 'Garden'], 'T')).toBe(13);
    expect(nextTableNumber(['Table 4', 'table 9'], 'Table')).toBe(10);
  });

  it('starts at 1 with no such name, and ignores names that only start alike', () => {
    expect(nextTableNumber([], 'T')).toBe(1);
    expect(nextTableNumber(['Terrace', 'T-2', 'T2a'], 'T')).toBe(1);
  });
});

describe('tableRange', () => {
  it('joins a letter prefix directly and a word prefix with a space', () => {
    expect(tableRange('T', 13, 15)).toEqual(['T13', 'T14', 'T15']);
    expect(tableRange('Table', 1, 2)).toEqual(['Table 1', 'Table 2']);
    expect(tableRange(' G- ', 1, 1)).toEqual(['G-1']);
    expect(tableRange('', 7, 8)).toEqual(['7', '8']);
  });

  it('is empty for a range that cannot be used', () => {
    expect(tableRange('T', 0, 3)).toEqual([]);
    expect(tableRange('T', 5, 4)).toEqual([]);
    expect(tableRange('T', 1.5, 4)).toEqual([]);
    expect(tableRange('T', Number.NaN, 4)).toEqual([]);
    expect(tableRange('T', 1, MAX_TABLES_AT_ONCE + 1)).toEqual([]);
    expect(tableRange('T', 1, MAX_TABLES_AT_ONCE)).toHaveLength(MAX_TABLES_AT_ONCE);
  });

  it('never makes a name longer than the server takes', () => {
    const [name] = tableRange('x'.repeat(20) + ' ' + 'y'.repeat(19), 123, 123);
    expect(name).toHaveLength(40);
  });
});

describe('takenNames', () => {
  it('lists the names a table already has, case ignored', () => {
    expect(takenNames(['T1', 'T2', 'T3'], ['t2', ' T3 ', 'Garden'])).toEqual(['T2', 'T3']);
    expect(takenNames(['T4'], ['T1'])).toEqual([]);
  });
});

describe('the phone form around them', () => {
  it('cleans one name as the server stores it', () => {
    expect(cleanTableName('  T   5 ')).toBe('T 5');
    expect(cleanTableName('   ')).toBe('');
  });

  it('previews a long range by its ends', () => {
    expect(namesPreview(['T1', 'T2', 'T3'])).toBe('T1, T2, T3');
    expect(namesPreview(['T1', 'T2', 'T3', 'T4'])).toBe('T1, T2 … T4');
  });

  it('reads a number box and knows a range that is too long', () => {
    expect(boxNumber(' 12 ')).toBe(12);
    expect(boxNumber('')).toBeNaN();
    expect(boxNumber('1a')).toBeNaN();
    expect(tooManyTables(1, 51)).toBe(true);
    expect(tooManyTables(1, 50)).toBe(false);
    expect(tooManyTables(Number.NaN, 50)).toBe(false);
  });
});
