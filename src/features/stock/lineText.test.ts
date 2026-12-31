import { describe, expect, it } from 'vitest';

import {
  COMMON_UNITS,
  hsnDescription,
  sentenceCase,
  shortText,
  unitName,
  unitOptions,
  unitWord,
} from './lineText';

const unit = (uqc: string, label: string, hint?: string) => ({
  uqc,
  label,
  sellUnitRule: 'FRACTIONAL_BASE',
  defaultPackUqc: null,
  allowsUnitsPerPack: true,
  registrationHint: hint,
});

describe('lineText', () => {
  it('writes server labels in sentence case and keeps abbreviations', () => {
    expect(sentenceCase('Batch Number')).toBe('Batch number');
    expect(sentenceCase('Company Name')).toBe('Company name');
    expect(sentenceCase('MRP per Strip')).toBe('MRP per strip');
    expect(sentenceCase('Temperature / Degree')).toBe('Temperature / degree');
    expect(sentenceCase('BILLIONS OF UNITS')).toBe('Billions of units');
    expect(sentenceCase('  ')).toBe('');
  });

  it('cuts long text at a word and marks the cut', () => {
    expect(shortText('short', 20)).toBe('short');
    expect(shortText('Bread, pastry, cakes, biscuits and other wares', 30)).toBe(
      'Bread, pastry, cakes, biscuits…',
    );
  });

  it('turns the HSN description into one or two plain lines', () => {
    const text = hsnDescription(
      "BREAD, PASTRY, CAKES, BISCUITS AND OTHER BAKERS' WARES, WHETHER OR NOT CONTAINING COCOA, COMMUNION WAFERS, EMPTY CACHETS",
    );
    expect(text?.startsWith('Bread, pastry, cakes, biscuits and other')).toBe(true);
    expect(text?.endsWith('…')).toBe(true);
    expect((text ?? '').length).toBeLessThanOrEqual(91);
    expect(hsnDescription(null)).toBeUndefined();
  });

  it('names units in plain words, never the code', () => {
    const units = [unit('BOU', 'BILLIONS OF UNITS')];
    expect(unitName('PCS')).toBe('Pieces');
    expect(unitName('unt')).toBe('Units');
    expect(unitName('KGS')).toBe('Kg');
    expect(unitName('BOU', units)).toBe('Billions of units');
    expect(unitName('XYZ')).toBe('XYZ');
    expect(unitName('')).toBe('');
    expect(unitWord('PCS')).toBe('pieces');
  });

  it('lists the everyday units first, then the rest by name', () => {
    const options = unitOptions([
      unit('BAL', 'BALE'),
      unit('DOZ', 'DOZEN'),
      unit('BAG', 'BAGS'),
      unit('KGS', 'KILOGRAMS', 'Stock counted in kg.'),
      unit('PCS', 'PIECES'),
    ]);
    expect(options.map((o) => o.label)).toEqual(['Pieces', 'Kg', 'Dozen', 'Bag', 'Bale']);
    expect(options[1]).toEqual({ value: 'KGS', label: 'Kg' });
    expect(COMMON_UNITS[0]).toBe('PCS');
  });
});
