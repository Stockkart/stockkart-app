/**
 * What the Recipes screens show, without a screen (web `CafeRecipesPage.tsx`, `RecipeEditor.tsx`,
 * `RecipeSuggestionsPanel.tsx`, `lib/recipeLabels.ts`; server `CafeRecipeService`, `RecipeUnits`).
 *
 * Server rules said before the save:
 * - an amount is a whole number from 1 to 1,000,000 in the ingredient's own unit;
 * - an ingredient can be used only when it is counted in grams, millilitres or pieces
 *   (`RecipeUnits.allows`); the server's refusal for any other unit is shown word for word;
 * - "No ingredients to track" cannot list ingredients; without it at least one line is needed;
 *   at most 50 lines, an ingredient once.
 */
import type {
  CafeRecipe,
  CafeRecipeLine,
  CafeRecipeStatus,
  CafeRecipeSuggestion,
  CafeRecipeSuggestionLine,
  SaveCafeRecipeRequest,
} from '../../../api/cafeMenuContracts';
import type { ChipTone } from '../../../components';
import { t } from '../../../i18n';
import type { StringId } from '../../../i18n';
import { dateShortText } from '../../../lib/dateText';
import { count } from '../../../lib/money';
import { nb } from '../../../lib/text';
import { unitLabel } from '../cafeForms';

export const MAX_RECIPE_LINES = 50;
export const MAX_RECIPE_AMOUNT = 1_000_000;

const ALLOWED_UNITS = new Set([
  'GMS',
  'G',
  'GM',
  'GRAM',
  'GRAMS',
  'MLT',
  'ML',
  'PCS',
  'PC',
  'PIECE',
  'PIECES',
]);

/** Whether a recipe may use an ingredient counted in this unit (`RecipeUnits.allows`). */
export function recipeUnitAllowed(baseUnit: string | null | undefined): boolean {
  return baseUnit != null && ALLOWED_UNITS.has(baseUnit.trim().toUpperCase());
}

type Slot = Pick<CafeRecipe, 'kind' | 'dishName' | 'portionName' | 'groupName' | 'optionName'>;

/** `Pizza · Large`, `Pizza`, or `Crust: Thin` for an extra option (the web's label). */
export function recipeSlotLabel(slot: Slot): string {
  if (slot.kind === 'EXTRA') return `${slot.groupName ?? ''}: ${slot.optionName ?? ''}`;
  return slot.portionName ? `${slot.dishName ?? ''} · ${slot.portionName}` : slot.dishName ?? '';
}

const STATUS: Record<CafeRecipeStatus, { label: StringId; tone: ChipTone }> = {
  MISSING: { label: 'recipes.missing', tone: 'warning' },
  NO_INGREDIENTS: { label: 'recipes.noIngredients', tone: 'neutral' },
  SET: { label: 'recipes.set', tone: 'success' },
};

export function recipeStatus(status: CafeRecipeStatus): { label: string; tone: ChipTone } {
  const s = STATUS[status] ?? STATUS.MISSING;
  return { label: t(s.label), tone: s.tone };
}

/** "120 g": an amount with its unit, kept on one line. */
export function amountText(quantity: number, baseUnit: string | null | undefined): string {
  return nb(`${count(quantity)} ${unitLabel(baseUnit)}`);
}

/** "Fresh Paneer 120 g, Oil 10 ml": a recipe on its row. */
export function recipeLinesText(lines: readonly CafeRecipeLine[]): string {
  return lines
    .map((l) => `${l.name ?? t('recipes.unknownIngredient')} ${amountText(l.quantity, l.baseUnit)}`)
    .join(', ');
}

export interface RecipeLineDraft {
  productId: string;
  name: string;
  baseUnit: string | null;
  /** As typed. */
  quantity: string;
}

export function lineDraftsOf(recipe: CafeRecipe): RecipeLineDraft[] {
  return recipe.lines.map((l) => ({
    productId: l.productId,
    name: l.name ?? t('recipes.unknownIngredient'),
    baseUnit: l.baseUnit,
    quantity: String(l.quantity),
  }));
}

/** A whole amount from 1 to 1,000,000, or null. */
export function recipeAmount(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n >= 1 && n <= MAX_RECIPE_AMOUNT ? n : null;
}

export type RecipeProblemKey = 'lines' | `line-${number}`;

export function recipeProblems(
  noIngredients: boolean,
  lines: readonly RecipeLineDraft[],
): Partial<Record<RecipeProblemKey, string>> {
  if (noIngredients) return {};
  const out: Partial<Record<RecipeProblemKey, string>> = {};
  if (lines.length === 0) out.lines = t('recipes.needLine');
  else if (lines.length > MAX_RECIPE_LINES) out.lines = t('recipes.tooManyLines');
  lines.forEach((l, i) => {
    if (recipeAmount(l.quantity) == null) out[`line-${i}`] = t('recipes.wholeAmount');
  });
  return out;
}

export function recipeRequest(
  target: string,
  noIngredients: boolean,
  lines: readonly RecipeLineDraft[],
): SaveCafeRecipeRequest {
  return {
    target,
    noIngredients,
    lines: noIngredients
      ? []
      : lines.map((l) => ({ productId: l.productId, quantity: recipeAmount(l.quantity) ?? 0 })),
  };
}

// --- suggestions ---

/** "Fresh Paneer: recipe 2,400 g, real use about 3,100 g". */
export function suggestionTitle(s: CafeRecipeSuggestion): string {
  return t('recipes.suggestionTitle', {
    name: s.name,
    expected: amountText(s.expected, s.baseUnit),
    real: amountText(s.realUse, s.baseUnit),
  });
}

/** "Counts of 12 Dec and 19 Dec · 42 plates". */
export function suggestionLine(s: CafeRecipeSuggestion): string {
  return t('recipes.suggestionLine', {
    from: dateShortText(s.from),
    to: dateShortText(s.to),
    plates: count(s.plates),
  });
}

/** "Now 120 g, suggested 150 g". */
export function suggestionChange(line: CafeRecipeSuggestionLine, baseUnit: string | null): string {
  return t('recipes.suggestionChange', {
    current: amountText(line.current, baseUnit),
    suggested: amountText(line.suggested, baseUnit),
  });
}

/** After Accept: "Paneer Tikka · Half now uses Fresh Paneer 150 g". */
export function acceptedText(recipe: CafeRecipe, productId: string): string {
  const saved = recipe.lines.find((l) => l.productId === productId);
  const label = recipeSlotLabel(recipe);
  return saved
    ? t('recipes.accepted', {
        label,
        name: saved.name ?? '',
        amount: amountText(saved.quantity, saved.baseUnit),
      })
    : t('recipes.acceptedPlain', { label });
}
