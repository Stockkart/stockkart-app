import { describe, expect, it } from 'vitest';

import type { CafeRecipe, CafeRecipeSuggestion } from '../../../api/cafeMenuContracts';
import {
  acceptedText,
  amountText,
  lineDraftsOf,
  recipeAmount,
  recipeLinesText,
  recipeProblems,
  recipeRequest,
  recipeSlotLabel,
  recipeStatus,
  recipeUnitAllowed,
  suggestionChange,
  suggestionLine,
  suggestionTitle,
} from './recipeView';

const half: CafeRecipe = {
  target: 'menu:tikka@half',
  kind: 'PORTION',
  dishName: 'Paneer Tikka',
  portionName: 'Half',
  status: 'SET',
  noIngredients: false,
  lines: [
    { productId: 'p1', name: 'Fresh Paneer', baseUnit: 'GMS', quantity: 120 },
    { productId: 'p2', name: 'Oil', baseUnit: 'MLT', quantity: 10 },
  ],
};

describe('recipe labels', () => {
  it('a portion, a dish without portions, an extra option', () => {
    expect(recipeSlotLabel(half)).toBe('Paneer Tikka · Half');
    expect(recipeSlotLabel({ kind: 'PORTION', dishName: 'Masala Chai' })).toBe('Masala Chai');
    expect(recipeSlotLabel({ kind: 'EXTRA', groupName: 'Milk', optionName: 'Oat milk' })).toBe(
      'Milk: Oat milk',
    );
  });

  it('the three states in the web’s words', () => {
    expect(recipeStatus('SET')).toEqual({ label: 'Recipe set', tone: 'success' });
    expect(recipeStatus('MISSING')).toEqual({ label: 'Missing recipe', tone: 'warning' });
    expect(recipeStatus('NO_INGREDIENTS')).toEqual({
      label: 'No ingredients to track',
      tone: 'neutral',
    });
  });

  it('amounts carry the unit in plain letters', () => {
    expect(amountText(120, 'GMS')).toBe('120\u00a0g');
    expect(amountText(1500, 'MLT')).toBe('1,500\u00a0ml');
    expect(recipeLinesText(half.lines)).toBe('Fresh Paneer 120\u00a0g, Oil 10\u00a0ml');
  });
});

describe('the server’s recipe rules, said first', () => {
  it('only grams, millilitres and pieces can be used', () => {
    for (const unit of ['GMS', 'g', 'MLT', 'ml', 'PCS', 'pieces']) {
      expect(recipeUnitAllowed(unit), unit).toBe(true);
    }
    for (const unit of ['KGS', 'LTR', 'UNT', 'BTL', '', null, undefined]) {
      expect(recipeUnitAllowed(unit), String(unit)).toBe(false);
    }
  });

  it('an amount is a whole number from 1 to 1,000,000', () => {
    expect(recipeAmount('120')).toBe(120);
    expect(recipeAmount('1,000')).toBe(1000);
    expect(recipeAmount('1000000')).toBe(1_000_000);
    for (const bad of ['', '0', '1.5', '-3', '1000001', 'ten']) {
      expect(recipeAmount(bad), bad).toBeNull();
    }
  });

  it('a recipe needs a line, unless it is marked "No ingredients to track"', () => {
    expect(recipeProblems(false, [])).toEqual({
      lines: 'Add at least one ingredient, or switch on “No ingredients to track”.',
    });
    expect(recipeProblems(true, [])).toEqual({});
    const lines = lineDraftsOf(half);
    lines[1].quantity = '1.5';
    expect(recipeProblems(false, lines)).toEqual({ 'line-1': 'Type a whole number above 0.' });
  });

  it('the request: the lines, or none when nothing is tracked', () => {
    expect(recipeRequest(half.target, false, lineDraftsOf(half))).toEqual({
      target: 'menu:tikka@half',
      noIngredients: false,
      lines: [
        { productId: 'p1', quantity: 120 },
        { productId: 'p2', quantity: 10 },
      ],
    });
    expect(recipeRequest(half.target, true, lineDraftsOf(half))).toEqual({
      target: 'menu:tikka@half',
      noIngredients: true,
      lines: [],
    });
  });
});

describe('suggestions', () => {
  const s: CafeRecipeSuggestion = {
    productId: 'p1',
    name: 'Fresh Paneer',
    baseUnit: 'GMS',
    openingCountId: 'c1',
    closingCountId: 'c2',
    from: '2026-12-12T10:00:00Z',
    to: '2026-12-19T10:00:00Z',
    realUse: 3100,
    expected: 2400,
    ratio: 1.29,
    plates: 42,
    recipeCount: 1,
    lines: [
      {
        target: half.target,
        kind: 'PORTION',
        dishName: 'Paneer Tikka',
        portionName: 'Half',
        current: 120,
        suggested: 150,
      },
    ],
  };

  it('says the server’s numbers, never its own', () => {
    expect(suggestionTitle(s)).toBe(
      'Fresh Paneer: recipe 2,400\u00a0g, real use about 3,100\u00a0g',
    );
    expect(suggestionLine(s)).toContain('42 plates');
    expect(suggestionLine({ ...s, plates: 1 })).toContain('1 plate');
    expect(suggestionChange(s.lines[0], s.baseUnit)).toBe('Now 120\u00a0g, suggested 150\u00a0g');
  });

  it('after Accept: what the recipe uses now', () => {
    const saved = { ...half, lines: [{ ...half.lines[0], quantity: 150 }] };
    expect(acceptedText(saved, 'p1')).toBe('Paneer Tikka · Half now uses Fresh Paneer 150\u00a0g');
    expect(acceptedText(saved, 'zz')).toBe('Paneer Tikka · Half saved');
  });
});
