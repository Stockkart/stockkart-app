/** Parity: cafe (menu). Render tests of the Recipes screens, through the screen harness. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  CafeRecipe,
  CafeRecipeList,
  CafeRecipeSuggestion,
} from '../../../api/cafeMenuContracts';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../../test-support/screen-harness';
import { RecipeEditScreen } from './RecipeEditScreen';
import { RecipesScreen } from './RecipesScreen';

const CAFE = { phase: 'ready' as const, user: USER, shop: { ...SHOP, verticalId: 'cafe' } };

const HALF: CafeRecipe = {
  target: 'menu:tikka@half',
  kind: 'PORTION',
  dishName: 'Paneer Tikka',
  portionName: 'Half',
  status: 'SET',
  noIngredients: false,
  lines: [{ productId: 'paneer', name: 'Fresh Paneer', baseUnit: 'GMS', quantity: 120 }],
};
const CHAI: CafeRecipe = {
  target: 'menu:chai',
  kind: 'PORTION',
  dishName: 'Masala Chai',
  status: 'MISSING',
  noIngredients: false,
  lines: [],
};
const OAT: CafeRecipe = {
  target: 'extra:milk=oat',
  kind: 'EXTRA',
  groupName: 'Milk',
  optionName: 'Oat milk',
  status: 'NO_INGREDIENTS',
  noIngredients: true,
  lines: [],
};
const LIST: CafeRecipeList = { entries: [HALF, CHAI, OAT], missingCount: 1 };
const recipes = async (missing: boolean): Promise<CafeRecipeList> =>
  missing ? { entries: [CHAI], missingCount: 1 } : LIST;

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

describe('Recipes', () => {
  it('lists every dish, portion and extra with its state, and filters the missing ones', async () => {
    const client = fakeClient({ recipes });
    renderScreen(<RecipesScreen />, { client, state: CAFE });
    const half = await screen.findByTestId('recipe-menu:tikka@half');
    expect(half.textContent).toContain('Paneer Tikka · Half');
    expect(half.textContent).toContain('Fresh Paneer 120\u00a0g');
    expect(half.textContent).toContain('Recipe set');
    expect(screen.getByTestId('recipe-menu:chai').textContent).toContain('Missing recipe');
    expect(screen.getByTestId('recipe-extra:milk=oat').textContent).toContain(
      'Milk: Oat milkNo ingredients to track',
    );
    // The filter chip carries the server's count.
    await waitFor(() =>
      expect(screen.getByTestId('recipes-view-missing').textContent).toBe('Missing recipe 1'),
    );
    fireEvent.click(screen.getByTestId('recipes-view-missing'));
    await waitFor(() => expect(client.recipes).toHaveBeenLastCalledWith(true));
    await waitFor(() => expect(screen.queryByTestId('recipe-menu:tikka@half')).toBeNull());
    fireEvent.click(screen.getByTestId('recipe-menu:chai'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeRecipe', { target: 'menu:chai' });
  });

  it('a cashier is told why, and nothing is asked of the server', async () => {
    const client = fakeClient({
      recipes,
      shopAccess: async () => ({
        role: 'CASHIER',
        owner: false,
        stockCorrection: { canCreate: true, canApprove: false },
      }),
    });
    renderScreen(<RecipesScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('recipes-denied')).textContent).toBe(
      'Only the owner or a manager can see or change recipes.',
    );
    expect(client.recipes).not.toHaveBeenCalled();
    expect(client.recipeSuggestions).not.toHaveBeenCalled();
  });

  it('suggestions load only when asked for; accept and ignore answer one recipe line', async () => {
    const suggestion: CafeRecipeSuggestion = {
      productId: 'paneer',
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
      recipeCount: 2,
      note: 'Fresh Paneer is used in 2 recipes; the gap may come from any of them',
      lines: [
        {
          target: 'menu:tikka@half',
          kind: 'PORTION',
          dishName: 'Paneer Tikka',
          portionName: 'Half',
          current: 120,
          suggested: 150,
        },
        {
          target: 'menu:tikka@full',
          kind: 'PORTION',
          dishName: 'Paneer Tikka',
          portionName: 'Full',
          current: 220,
          suggested: 280,
        },
      ],
    };
    const client = fakeClient({
      recipes,
      recipeSuggestions: async () => [suggestion],
      acceptRecipeSuggestion: async () => ({
        ...HALF,
        lines: [{ ...HALF.lines[0], quantity: 150 }],
      }),
      ignoreRecipeSuggestion: async () => undefined,
    });
    renderScreen(<RecipesScreen />, { client, state: CAFE });
    await screen.findByTestId('recipe-menu:chai');
    expect(client.recipeSuggestions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('recipes-view-suggestions'));
    const card = await screen.findByTestId('suggest-paneer');
    expect(card.textContent).toContain(
      'Fresh Paneer: recipe 2,400\u00a0g, real use about 3,100\u00a0g',
    );
    expect(card.textContent).toContain('42 plates');
    expect(card.textContent).toContain('the gap may come from any of them');
    expect(card.textContent).toContain('Now 120\u00a0g, suggested 150\u00a0g');
    fireEvent.click(screen.getByTestId('suggest-paneer-menu:tikka@half-accept'));
    await waitFor(() =>
      expect(client.acceptRecipeSuggestion).toHaveBeenCalledWith({
        countId: 'c2',
        target: 'menu:tikka@half',
        productId: 'paneer',
      }),
    );
    expect((await screen.findByTestId('suggest-banner')).textContent).toBe(
      'Paneer Tikka · Half now uses Fresh Paneer 150\u00a0g',
    );
    // Answered, so the list is read again.
    await waitFor(() => expect(client.recipeSuggestions).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId('suggest-paneer-menu:tikka@full-ignore'));
    await waitFor(() =>
      expect(client.ignoreRecipeSuggestion).toHaveBeenCalledWith({
        countId: 'c2',
        target: 'menu:tikka@full',
        productId: 'paneer',
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('suggest-banner').textContent).toBe(
        'Paneer Tikka · Full ignored until the next count',
      ),
    );
  });

  it('no suggestions: says when one shows', async () => {
    const client = fakeClient({ recipes });
    renderScreen(<RecipesScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('recipes-view-suggestions'));
    expect((await screen.findByTestId('suggest-empty')).textContent).toContain(
      'No suggestions right now',
    );
  });
});

describe('One recipe', () => {
  it('sets a recipe: find the ingredient, type a whole amount in its unit, save', async () => {
    const client = fakeClient({
      recipes,
      suggestProducts: async () => [
        { id: 'milk', name: 'Toned Milk', baseUnit: 'MLT' },
        { id: 'sugar', name: 'Sugar', baseUnit: 'KGS' },
      ],
      saveRecipe: async () => ({ ...CHAI, status: 'SET' }),
    });
    route.params = { target: 'menu:chai' };
    renderScreen(<RecipeEditScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('recipe-label')).textContent).toBe('Masala Chai');
    // Nothing to delete while there is no recipe.
    expect(screen.queryByTestId('recipe-more')).toBeNull();
    fireEvent.click(screen.getByTestId('recipe-save'));
    expect(screen.getByTestId('recipe-lines-error').textContent).toContain(
      'Add at least one ingredient',
    );
    type('recipe-search', 'mi');
    const milk = await screen.findByTestId('recipe-add-milk');
    expect(milk.textContent).toContain('Counted in millilitres');
    // The unit rule: kilograms cannot be used, and the row says why.
    const sugar = screen.getByTestId('recipe-add-sugar');
    expect(sugar.textContent).toContain(
      'Counted in kilograms. A recipe needs an ingredient counted in grams, millilitres or pieces.',
    );
    fireEvent.click(sugar);
    expect(screen.queryByTestId('recipe-line-sugar-input')).toBeNull();
    fireEvent.click(milk);
    fireEvent.click(screen.getByTestId('recipe-save'));
    expect(screen.getByTestId('recipe-line-milk-error').textContent).toBe(
      'Type a whole number above 0.',
    );
    expect(client.saveRecipe).not.toHaveBeenCalled();
    type('recipe-line-milk-input', '150');
    fireEvent.click(screen.getByTestId('recipe-save'));
    await waitFor(() =>
      expect(client.saveRecipe).toHaveBeenCalledWith({
        target: 'menu:chai',
        noIngredients: false,
        lines: [{ productId: 'milk', quantity: 150 }],
      }),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('"No ingredients to track" sends no lines', async () => {
    const client = fakeClient({ recipes, saveRecipe: async () => ({ ...HALF }) });
    route.params = { target: 'menu:tikka@half' };
    renderScreen(<RecipeEditScreen />, { client, state: CAFE });
    expect(
      ((await screen.findByTestId('recipe-line-paneer-input')) as HTMLInputElement).value,
    ).toBe('120');
    fireEvent.click(screen.getByTestId('recipe-none'));
    expect(screen.queryByTestId('recipe-line-paneer-input')).toBeNull();
    fireEvent.click(screen.getByTestId('recipe-save'));
    await waitFor(() =>
      expect(client.saveRecipe).toHaveBeenCalledWith({
        target: 'menu:tikka@half',
        noIngredients: true,
        lines: [],
      }),
    );
  });

  it('clears a recipe after asking', async () => {
    const client = fakeClient({ recipes, deleteRecipe: async () => undefined });
    route.params = { target: 'extra:milk=oat' };
    renderScreen(<RecipeEditScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('recipe-label')).textContent).toBe('Milk: Oat milk');
    fireEvent.click(screen.getByTestId('recipe-more'));
    fireEvent.click(screen.getByTestId('recipe-delete'));
    expect(screen.getByTestId('recipe-delete-ask').textContent).toContain(
      'Its sales stop taking ingredients off stock.',
    );
    expect(client.deleteRecipe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('recipe-delete-ask-confirm'));
    await waitFor(() => expect(client.deleteRecipe).toHaveBeenCalledWith('extra:milk=oat'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('shows the server’s refusal word for word and keeps the form', async () => {
    const words =
      'Sugar is counted in KGS. Recipes need ingredients counted in g / ml / pcs: register it again in g / ml / pcs (you can still buy it in kg or L as a pack of 1000).';
    const client = fakeClient({
      recipes,
      saveRecipe: async () => {
        throw new ServerRefusal(400, words);
      },
    });
    route.params = { target: 'menu:tikka@half' };
    renderScreen(<RecipeEditScreen />, { client, state: CAFE });
    await screen.findByTestId('recipe-line-paneer-input');
    type('recipe-line-paneer-input', '130');
    fireEvent.click(screen.getByTestId('recipe-save'));
    expect((await screen.findByTestId('recipe-error')).textContent).toBe(words);
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((screen.getByTestId('recipe-line-paneer-input') as HTMLInputElement).value).toBe('130');
  });

  it('a dish that left the menu says so', async () => {
    const client = fakeClient({ recipes });
    route.params = { target: 'menu:gone' };
    renderScreen(<RecipeEditScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('recipe-missing')).textContent).toContain(
      'This dish or extra is not on the menu any more.',
    );
  });
});
