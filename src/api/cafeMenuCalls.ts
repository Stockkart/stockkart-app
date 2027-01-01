/**
 * Parity: cafe (menu editor and recipes). The whole-menu save, photos and recipes. Spread into `cafeClient.ts`.
 *
 * Server facts (inventory-api `origin/main`, Dec 2026):
 * - `PUT /shops/me/menu` saves the WHOLE menu and needs the `revision` it was read at. A stale one
 *   is refused with 400 "Menu revision conflict — reload the menu and try again (expected revision
 *   N)"; `menuSave.ts` reloads and re-applies the user's change. Owner, admin or manager only (403).
 * - `PUT /shops/me/menu/photos` is multipart, part `file`, PNG or JPEG of at most 2 MB; the answer's
 *   `photoKey` goes on a dish with the next menu save. Owner, admin or manager only.
 * - `GET /shops/me/menu/photos?key=` answers the image bytes to any member; it needs the session's
 *   headers, so an `Image` gets `{ uri, headers }`.
 * - `/cafe/recipes*` is owner, admin or manager only (403 for the rest).
 */
import type { ShopMenu } from './cafeContracts';
import type { CafeClientIo } from './cafeClient';
import type {
  CafeRecipe,
  CafeRecipeList,
  CafeRecipeSuggestion,
  CafeRecipeSuggestionAction,
  MenuPhotoFile,
  SaveCafeRecipeRequest,
  SaveShopMenuRequest,
} from './cafeMenuContracts';

export interface CafeMenuCalls {
  saveMenu(request: SaveShopMenuRequest): Promise<ShopMenu>;
  uploadMenuPhoto(photo: MenuPhotoFile): Promise<{ photoKey: string }>;
  /** A dish photo's address and the headers an `Image` must send. */
  menuPhoto(key: string): { url: string; headers: Record<string, string> };
  recipes(missingOnly: boolean): Promise<CafeRecipeList>;
  saveRecipe(request: SaveCafeRecipeRequest): Promise<CafeRecipe>;
  deleteRecipe(target: string): Promise<void>;
  recipeSuggestions(): Promise<CafeRecipeSuggestion[]>;
  acceptRecipeSuggestion(action: CafeRecipeSuggestionAction): Promise<CafeRecipe>;
  ignoreRecipeSuggestion(action: CafeRecipeSuggestionAction): Promise<void>;
}

export function cafeMenuMethods(io: CafeClientIo): CafeMenuCalls {
  const { call } = io;
  const enc = encodeURIComponent;
  return {
    saveMenu: (request) => call<ShopMenu>('PUT', '/shops/me/menu', request),
    uploadMenuPhoto(photo) {
      const form = new FormData();
      // React Native's FormData takes a file as { uri, name, type }.
      form.append('file', {
        uri: photo.uri,
        name: photo.name,
        type: 'image/jpeg',
      } as unknown as Blob);
      return call<{ photoKey: string }>('PUT', '/shops/me/menu/photos', form);
    },
    menuPhoto: (key) => io.download(`/shops/me/menu/photos?key=${enc(key)}`, 'image/*'),
    async recipes(missingOnly) {
      const list = await call<CafeRecipeList>(
        'GET',
        `/cafe/recipes${missingOnly ? '?missing=true' : ''}`,
      );
      return { entries: list?.entries ?? [], missingCount: list?.missingCount ?? 0 };
    },
    saveRecipe: (request) => call<CafeRecipe>('PUT', '/cafe/recipes', request),
    async deleteRecipe(target) {
      await call<unknown>('DELETE', `/cafe/recipes?target=${enc(target)}`);
    },
    async recipeSuggestions() {
      const list = await call<{ suggestions?: CafeRecipeSuggestion[] | null }>(
        'GET',
        '/cafe/recipes/suggestions',
      );
      return list?.suggestions ?? [];
    },
    acceptRecipeSuggestion: (action) =>
      call<CafeRecipe>('POST', '/cafe/recipes/suggestions/accept', action),
    async ignoreRecipeSuggestion(action) {
      await call<unknown>('POST', '/cafe/recipes/suggestions/ignore', action);
    },
  };
}
