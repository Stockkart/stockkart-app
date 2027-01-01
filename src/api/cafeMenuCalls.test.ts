import { describe, expect, it, vi } from 'vitest';

import type { CafeClientIo } from './cafeClient';
import { cafeMenuMethods } from './cafeMenuCalls';

function io(answer: unknown = {}) {
  const call = vi.fn(async () => answer);
  const download = vi.fn((path: string, accept: string) => ({
    url: `https://api.test${path}`,
    headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 's1', Accept: accept },
  }));
  const client = cafeMenuMethods({ call, download } as unknown as CafeClientIo);
  return { client, call, download };
}

describe('cafe menu calls', () => {
  it('saves the whole menu with its revision', async () => {
    const { client, call } = io({ id: 'm', revision: 8, sections: [] });
    const request = { revision: 7, sections: [], menuPricesIncludeGst: true };
    expect(await client.saveMenu(request)).toMatchObject({ revision: 8 });
    expect(call).toHaveBeenCalledWith('PUT', '/shops/me/menu', request);
  });

  it('uploads a dish photo as multipart, part `file`', async () => {
    const { client, call } = io({ photoKey: 'shops/s1/menu/a.jpg' });
    await client.uploadMenuPhoto({ uri: 'file:///p.jpg', name: 'dish.jpg' });
    const [method, path, body] = call.mock.calls[0] as unknown as [string, string, FormData];
    expect([method, path]).toEqual(['PUT', '/shops/me/menu/photos']);
    expect(body).toBeInstanceOf(FormData);
    expect(body.has('file')).toBe(true);
  });

  it('a photo is read with the session’s headers, its key escaped', () => {
    const { client } = io();
    const source = client.menuPhoto('shops/s1/menu/a b.jpg');
    expect(source.url).toBe(
      'https://api.test/shops/me/menu/photos?key=shops%2Fs1%2Fmenu%2Fa%20b.jpg',
    );
    expect(source.headers).toMatchObject({ Authorization: 'Bearer tok', Accept: 'image/*' });
  });

  it('recipes: list (all or missing), save, delete by target in the query', async () => {
    const { client, call } = io({ entries: null, missingCount: 2 });
    expect(await client.recipes(false)).toEqual({ entries: [], missingCount: 2 });
    await client.recipes(true);
    await client.saveRecipe({ target: 'menu:a@half', noIngredients: true, lines: [] });
    await client.deleteRecipe('extra:milk=oat');
    expect(call.mock.calls.map((c) => (c as unknown[]).slice(0, 2))).toEqual([
      ['GET', '/cafe/recipes'],
      ['GET', '/cafe/recipes?missing=true'],
      ['PUT', '/cafe/recipes'],
      ['DELETE', '/cafe/recipes?target=extra%3Amilk%3Doat'],
    ]);
  });

  it('suggestions: list, accept and ignore one recipe line', async () => {
    const { client, call } = io({ suggestions: null });
    expect(await client.recipeSuggestions()).toEqual([]);
    const action = { countId: 'c2', target: 'menu:a', productId: 'p1' };
    await client.acceptRecipeSuggestion(action);
    await client.ignoreRecipeSuggestion(action);
    expect(call.mock.calls.slice(1)).toEqual([
      ['POST', '/cafe/recipes/suggestions/accept', action],
      ['POST', '/cafe/recipes/suggestions/ignore', action],
    ]);
  });
});
