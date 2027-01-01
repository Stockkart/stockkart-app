/**
 * Parity: cafe (menu editor and recipes). Types of `cafeMenuCalls.ts`, mirrored from the web's
 * `core/product/src/api/menu.api.ts` and `plugins/cafe/src/types/recipes.ts` and checked against
 * inventory-api (`ShopMenuService`, `CafeMenuVerticalValidator`, `CafeRecipeService`).
 */
import type { ExtraOption, FoodType, MenuItem, MenuRate, MenuSection } from './cafeContracts';

/** `NONE` is never stored: a save sends it to clear a dish's or an option's food mark. */
export type SaveFoodType = FoodType | 'NONE';

/** A dish as a save sends it. Fields the phone does not know ride along untouched. */
export interface SaveMenuItem extends Omit<MenuItem, 'foodType' | 'rates'> {
  foodType?: SaveFoodType | null;
  /** A new portion's id is made on the phone exactly as the web makes it (`dishForm.ts`). */
  rates?: MenuRate[] | null;
}

export interface SaveMenuSection extends Omit<MenuSection, 'items'> {
  items: SaveMenuItem[];
}

/** An option as a save sends it: a new one has no id (the server makes a slug of its name). */
export interface SaveExtraOption extends Omit<ExtraOption, 'id' | 'foodType'> {
  id?: string;
  foodType?: SaveFoodType | null;
}

/** A group as a save sends it: a new one has no id (the server makes a slug of its name). */
export interface SaveExtraGroup {
  id?: string;
  name: string;
  required: boolean;
  min: number;
  max: number;
  options: SaveExtraOption[];
}

/**
 * (`UpsertShopMenuRequest`) The WHOLE menu with the `revision` it was read at. A stale revision is
 * refused with 400 "Menu revision conflict — reload the menu and try again (expected revision N)".
 * `extraGroups` left out keeps the stored groups; `[]` clears them.
 */
export interface SaveShopMenuRequest {
  revision: number;
  sections: SaveMenuSection[];
  menuPricesIncludeGst?: boolean;
  extraGroups?: SaveExtraGroup[];
}

/** A dish photo on the phone, already a small JPEG. */
export interface MenuPhotoFile {
  uri: string;
  name: string;
}

// --- recipes: `plugins/cafe/src/types/recipes.ts` ---

export type CafeRecipeKind = 'PORTION' | 'EXTRA';
/** `NO_INGREDIENTS` counts as having a recipe: it never shows as missing. */
export type CafeRecipeStatus = 'MISSING' | 'NO_INGREDIENTS' | 'SET';

export interface CafeRecipeLine {
  productId: string;
  name: string | null;
  /** The ingredient's base unit; the quantity is a whole number of it. */
  baseUnit: string | null;
  quantity: number;
}

/** One recipe slot: a dish, one of its portions, or an extra option. */
export interface CafeRecipe {
  /** `menu:<item>`, `menu:<item>@<portion>` or `extra:<group>=<option>`. */
  target: string;
  kind: CafeRecipeKind;
  dishName?: string | null;
  portionName?: string | null;
  groupName?: string | null;
  optionName?: string | null;
  status: CafeRecipeStatus;
  noIngredients: boolean;
  lines: CafeRecipeLine[];
}

export interface CafeRecipeList {
  entries: CafeRecipe[];
  /** Slots with no recipe, whatever the filter. */
  missingCount: number;
}

/** Replaces the target's recipe. `lines` is empty when `noIngredients` is set. */
export interface SaveCafeRecipeRequest {
  target: string;
  noIngredients: boolean;
  lines: Array<{ productId: string; quantity: number }>;
}

export interface CafeRecipeSuggestionLine {
  target: string;
  kind: CafeRecipeKind;
  dishName?: string | null;
  portionName?: string | null;
  groupName?: string | null;
  optionName?: string | null;
  current: number;
  suggested: number;
}

/** One ingredient whose real use between its two latest counts is over 15% off its recipes. */
export interface CafeRecipeSuggestion {
  productId: string;
  name: string;
  baseUnit: string | null;
  openingCountId: string;
  /** Accept and ignore name this count. */
  closingCountId: string;
  from: string;
  to: string;
  realUse: number;
  expected: number;
  ratio: number;
  plates: number;
  recipeCount: number;
  note?: string | null;
  lines: CafeRecipeSuggestionLine[];
}

export interface CafeRecipeSuggestionAction {
  countId: string;
  target: string;
  productId: string;
}
