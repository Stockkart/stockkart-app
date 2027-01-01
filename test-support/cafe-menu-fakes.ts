/** Parity: cafe (menu). Fakes of `src/api/cafeMenuCalls.ts`: reads answer empty, writes never settle. */
import type { CafeMenuCalls } from '../src/api/cafeMenuCalls';

const never = () => new Promise<never>(() => undefined);

export const CAFE_MENU_FAKES: Record<keyof CafeMenuCalls, unknown> = {
  saveMenu: never,
  uploadMenuPhoto: never,
  menuPhoto: (key: string) => ({
    url: `https://api.test/shops/me/menu/photos?key=${encodeURIComponent(key)}`,
    headers: {},
  }),
  recipes: async () => ({ entries: [], missingCount: 0 }),
  saveRecipe: never,
  deleteRecipe: never,
  recipeSuggestions: async () => [],
  acceptRecipeSuggestion: never,
  ignoreRecipeSuggestion: never,
};
