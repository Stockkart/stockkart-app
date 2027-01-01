/**
 * Parity: cafe (menu). Live contract test of the menu editor and the recipes: every request is
 * built by the app's own code (`cafeMenuCalls`, `menuOps`, `menuSave`, `dishForm`, `groupForm`,
 * `recipeView`) and sent to a real inventory-api. Skipped unless `SHOP_CONTRACT_URL` is set (same
 * variables as `liveCafe`); the cafe shop is `SHOP_CONTRACT_CAFE_SHOP`, else the user's shop
 * named "Sharma Cafe" (`~/shop-test/seed_wave7.py`).
 *
 * It adds ONE test section with ONE test dish (and one test extras group) to that shop's menu,
 * and takes them out again at the end, so the seeded dishes other tests use (Paneer Tikka Half /
 * Full, Cold Coffee with its Milk and Add-ons groups) are sent back exactly as they were read.
 * Throwaway stack only. Run contract files one after another (`--no-file-parallelism`).
 */
import { afterAll, describe, expect, it } from 'vitest';

import type { ShopMenu } from '../api/cafeContracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, ServerRefusal } from '../api/transport';
import { dishOf, draftOf, newMenuId } from '../features/cafe/menuEdit/dishForm';
import { groupDraftOf, groupOf } from '../features/cafe/menuEdit/groupForm';
import {
  applyOp,
  dishIn,
  draftOfMenu,
  toSaveRequest,
  type MenuOp,
} from '../features/cafe/menuEdit/menuOps';
import { isRevisionClash, saveMenuOp } from '../features/cafe/menuEdit/menuSave';
import {
  lineDraftsOf,
  recipeRequest,
  recipeSlotLabel,
  recipeUnitAllowed,
} from '../features/cafe/menuEdit/recipeView';
import { confirmAvailability } from '../features/cafe/menuEdit/soldOut';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

/** A 1 × 1 PNG: the smallest picture the photo upload can be shown to take. */
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

live('inventory-api takes the menu editor’s and the recipes’ requests', () => {
  let token: string | null = null;
  let shopId: string | null = process.env.SHOP_CONTRACT_CAFE_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  const io = { load: () => client.menu(), save: client.saveMenu };
  const run = Date.now().toString(36);
  const sectionId = newMenuId();
  const sectionTitle = `Contract menu ${run}`;
  const dishId = newMenuId();
  const dishName = `Contract dish ${run}`;
  const groupName = `Contract sauce ${run}`;
  /** The seeded menu as first read: what must be there again at the end. */
  let seed: ShopMenu;

  async function ready() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
    if (!shopId) {
      const shops = await client.myShops();
      shopId = shops.find((s) => s.shopName === 'Sharma Cafe')?.shopId ?? null;
    }
    expect(shopId).toBeTruthy();
    seed = await client.menu();
  }

  async function refusal(work: Promise<unknown>): Promise<ServerRefusal> {
    const error = await work.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ServerRefusal);
    return error as ServerRefusal;
  }

  async function apply(op: MenuOp): Promise<ShopMenu> {
    const outcome = await saveMenuOp(io, await client.menu(), op);
    if (outcome.kind !== 'saved') throw new Error(`not saved: ${JSON.stringify(outcome)}`);
    return outcome.menu;
  }

  /** Takes out whatever a failed run left, so the seed menu is as it was. */
  async function cleanUp() {
    if (!token) return;
    const menu = await client.menu();
    for (const section of menu.sections.filter((s) => s.title.startsWith('Contract menu '))) {
      await apply({
        kind: 'deleteSection',
        sectionId: section.id,
        dishIds: section.items.map((d) => d.id),
      });
    }
    const after = await client.menu();
    for (const group of (after.extraGroups ?? []).filter((g) =>
      g.name.startsWith('Contract sauce '),
    )) {
      await apply({ kind: 'deleteGroup', groupId: group.id });
    }
  }

  afterAll(cleanUp);

  it('reads the menu: revision, sections, portions with frozen ids, extras groups', async () => {
    await ready();
    await cleanUp();
    seed = await client.menu();
    expect(typeof seed.revision).toBe('number');
    const dishes = seed.sections.flatMap((s) => s.items);
    const tikka = dishes.find((d) => d.name === 'Paneer Tikka');
    expect(tikka?.rates?.map((r) => r.id)).toEqual(['half', 'full']);
    expect(tikka?.sellingPrice).toBeNull();
    const coffee = dishes.find((d) => d.name === 'Cold Coffee');
    expect([...(coffee?.extraGroupIds ?? [])].sort()).toEqual(['addons', 'milk']);
    const milk = seed.extraGroups?.find((g) => g.id === 'milk');
    expect(milk).toMatchObject({ required: true, min: 1, max: 1 });
    expect(typeof seed.menuPricesIncludeGst).toBe('boolean');
  });

  it('refuses a save made from an old copy: 400 "Menu revision conflict"', async () => {
    await ready();
    const stale = { ...toSaveRequest(draftOfMenu(seed)), revision: (seed.revision ?? 0) - 1 };
    const error = await refusal(client.saveMenu(stale));
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/^Menu revision conflict — reload the menu and try again/);
    expect(isRevisionClash(error)).toBe(true);
    // Nothing was written.
    expect((await client.menu()).revision).toBe(seed.revision);
  });

  it('refuses the menu the form would refuse first, in words a screen can show', async () => {
    await ready();
    const bad = applyOp(seed, {
      kind: 'addDish',
      sectionId: seed.sections[0].id,
      dish: { id: newMenuId(), name: 'No price', sellingPrice: 0, sellMode: 'menu' },
    });
    if (!bad.ok) throw new Error('not applied');
    const error = await refusal(client.saveMenu(toSaveRequest(bad.next)));
    expect(error.status).toBe(400);
    expect(error.message).toBe('Menu item selling price must be positive for: No price');
  });

  it('adds a test dish in a new test section; everything else comes back as it was', async () => {
    await ready();
    const draft = {
      ...draftOf(null, sectionId),
      name: dishName,
      foodType: 'VEG' as const,
      priceMode: 'portions' as const,
      portions: [
        { id: '', name: 'Contract Half', price: '90' },
        { id: '', name: 'Contract Full', price: '160.50' },
      ],
      station: 'BAR',
      extraGroupIds: ['addons'],
      spicy: true,
      description: 'Made by the contract test',
    };
    const outcome = await saveMenuOp(io, seed, {
      kind: 'addDish',
      sectionId,
      newSection: { id: sectionId, title: sectionTitle },
      dish: dishOf(draft, null, dishId),
    });
    if (outcome.kind !== 'saved') throw new Error(`not saved: ${JSON.stringify(outcome)}`);
    expect(outcome.reapplied).toBe(false);
    const menu = outcome.menu;
    expect(menu.revision).toBe((seed.revision ?? 0) + 1);
    const section = menu.sections[menu.sections.length - 1];
    expect(section).toMatchObject({ id: sectionId, title: sectionTitle });
    // The ids made on the phone are the ids the server keeps.
    expect(section.items[0]).toMatchObject({
      id: dishId,
      name: dishName,
      sellingPrice: null,
      sellMode: 'menu',
      available: true,
      department: 'BAR',
      foodType: 'VEG',
      spicy: true,
      description: 'Made by the contract test',
      extraGroupIds: ['addons'],
      rates: [
        { id: 'contract-half', name: 'Contract Half', price: 90 },
        { id: 'contract-full', name: 'Contract Full', price: 160.5 },
      ],
    });
    expect(menu.sections.slice(0, -1)).toEqual(seed.sections);
    expect(menu.extraGroups).toEqual(seed.extraGroups);
  });

  it('the sold-out switch answers the new revision; the phone makes sure the flag is really kept', async () => {
    await ready();
    const before = await client.menu();
    const { revision } = await client.setMenuAvailability([{ id: dishId, available: false }]);
    expect(revision).toBe((before.revision ?? 0) + 1);
    const read = await client.menu();
    expect(read.revision).toBe(revision);
    const kept = dishIn(read, dishId)?.dish.available === false;
    if (!kept) {
      // inventory-api `origin/main` (Dec 2026): the PATCH answers 200 and moves the revision on, but
      // its array filter names `items.id` while a saved menu stores `items._id`, so no flag
      // changes. Reported; `confirmAvailability` is what the screens do about it.
      console.warn('PATCH /shops/me/menu/availability did not change the dish (server bug)');
    }
    const check = await confirmAvailability(
      { load: () => client.menu(), save: (menu, op) => saveMenuOp(io, menu, op) },
      dishId,
      false,
    );
    expect(check.kind).toBe('kept');
    expect(dishIn(await client.menu(), dishId)?.dish.available).toBe(false);
  });

  it('a save made from an older copy clashes, is put on the fresh menu, and keeps what others did', async () => {
    await ready();
    const before = await client.menu();
    // Someone else's change in between: the revision moves on.
    const { revision } = await client.setMenuAvailability([{ id: dishId, available: false }]);
    expect(revision).toBe((before.revision ?? 0) + 1);
    const at = dishIn(before, dishId);
    if (!at) throw new Error('the test dish is missing');
    const draft = draftOf(at.dish, at.sectionId);
    draft.portions[0] = { ...draft.portions[0], name: 'Contract Small', price: '95' };
    const outcome = await saveMenuOp(io, before, {
      kind: 'editDish',
      dishId,
      base: at.dish,
      next: dishOf(draft, at.dish, dishId),
      fromSectionId: at.sectionId,
      toSectionId: at.sectionId,
    });
    expect(outcome).toMatchObject({ kind: 'saved', reapplied: true });
    const dish = dishIn(outcome.menu, dishId)?.dish;
    // The rename kept the portion's id; the sold-out flag from before is still there.
    expect(dish?.rates?.[0]).toEqual({ id: 'contract-half', name: 'Contract Small', price: 95 });
    expect(dish?.available).toBe(false);
    expect(outcome.menu.revision).toBe(revision + 1);
  });

  it('an extras group: saved without an id, the server makes one; clearing a dish detail', async () => {
    await ready();
    const draft = groupDraftOf(null);
    draft.name = groupName;
    draft.options[0] = { ...draft.options[0], name: 'Contract mint' };
    draft.options[1] = {
      ...draft.options[1],
      name: 'Contract chilli',
      price: '10',
      foodType: 'VEG',
    };
    const menu = await apply({ kind: 'saveGroup', base: null, next: groupOf(draft, null) });
    const group = menu.extraGroups?.find((g) => g.name === groupName);
    expect(group?.id).toMatch(/^contract-sauce-/);
    expect(group?.options.map((o) => [o.id, o.price])).toEqual([
      ['contract-mint', 0],
      ['contract-chilli', 10],
    ]);
    // Clear the description and the food mark, swap the extras: the clear markers are understood.
    const at = dishIn(menu, dishId);
    if (!at || !group) throw new Error('the test dish or group is missing');
    const next = {
      ...draftOf(at.dish, at.sectionId),
      description: '',
      foodType: 'NONE' as const,
      spicy: false,
      extraGroupIds: [group.id],
      available: true,
    };
    const saved = await apply({
      kind: 'editDish',
      dishId,
      base: at.dish,
      next: dishOf(next, at.dish, dishId),
      fromSectionId: at.sectionId,
      toSectionId: at.sectionId,
    });
    expect(dishIn(saved, dishId)?.dish).toMatchObject({
      description: null,
      foodType: null,
      spicy: false,
      extraGroupIds: [group.id],
      available: true,
    });
    // A group a dish still offers cannot simply be dropped: the server says which dish.
    const dropped = toSaveRequest(draftOfMenu(saved));
    dropped.extraGroups = dropped.extraGroups?.filter((g) => g.id !== group.id);
    const error = await refusal(client.saveMenu(dropped));
    expect(error.message).toContain(`Remove the extra group "${group.id}" from ${dishName} first`);
  });

  it('a dish photo: multipart part `file`, the key goes on the dish, the bytes need the session', async () => {
    await ready();
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'dish.png');
    const photo = client.menuPhoto('x');
    const answer = await fetch(`${URL_}/shops/me/menu/photos`, {
      method: 'PUT',
      headers: { Authorization: photo.headers.Authorization, 'X-Shop-Id': shopId ?? '' },
      body: form,
    });
    expect(answer.status).toBe(200);
    const { photoKey } = ((await answer.json()) as { data: { photoKey: string } }).data;
    expect(photoKey).toContain(`shops/${shopId}/menu/`);
    const menu = await client.menu();
    const at = dishIn(menu, dishId);
    if (!at) throw new Error('the test dish is missing');
    const saved = await apply({
      kind: 'editDish',
      dishId,
      base: at.dish,
      next: dishOf({ ...draftOf(at.dish, at.sectionId), photoKey }, at.dish, dishId),
      fromSectionId: at.sectionId,
      toSectionId: at.sectionId,
    });
    expect(dishIn(saved, dishId)?.dish.photoKey).toBe(photoKey);
    const source = client.menuPhoto(photoKey);
    const image = await fetch(source.url, { headers: source.headers });
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toMatch(/^image\//);
    // Without the session's headers the photo is not served.
    expect((await fetch(source.url)).status).not.toBe(200);
    // Not a picture: refused in words.
    const text = new FormData();
    text.append('file', new Blob(['hello'], { type: 'text/plain' }), 'x.txt');
    const refused = await fetch(`${URL_}/shops/me/menu/photos`, {
      method: 'PUT',
      headers: { Authorization: photo.headers.Authorization, 'X-Shop-Id': shopId ?? '' },
      body: text,
    });
    expect(refused.status).toBe(400);
  });

  it('recipes: list, set, the unit and whole-number rules, no ingredients, clear', async () => {
    await ready();
    const target = `menu:${dishId}@contract-half`;
    const list = await client.recipes(false);
    const slot = list.entries.find((e) => e.target === target);
    expect(slot).toMatchObject({ kind: 'PORTION', status: 'MISSING', noIngredients: false });
    expect(slot && recipeSlotLabel(slot)).toBe(`${dishName} · Contract Small`);
    expect(list.entries.some((e) => e.target === `menu:${dishId}@contract-full`)).toBe(true);
    expect(list.entries.some((e) => e.kind === 'EXTRA' && e.target === 'extra:milk=oat')).toBe(
      true,
    );
    const missing = await client.recipes(true);
    expect(missing.missingCount).toBe(list.missingCount);
    expect(missing.entries.every((e) => e.status === 'MISSING')).toBe(true);

    const found = await client.suggestProducts('paneer');
    const paneer = found.find((p) => recipeUnitAllowed(p.baseUnit));
    if (!paneer || !slot) throw new Error('seed an ingredient counted in grams first');
    const saved = await client.saveRecipe(
      recipeRequest(target, false, [
        {
          productId: paneer.id,
          name: paneer.name,
          baseUnit: paneer.baseUnit ?? null,
          quantity: '50',
        },
      ]),
    );
    expect(saved).toMatchObject({ target, status: 'SET', noIngredients: false });
    expect(saved.lines).toEqual([
      { productId: paneer.id, name: paneer.name, baseUnit: paneer.baseUnit, quantity: 50 },
    ]);
    expect(lineDraftsOf(saved)[0].quantity).toBe('50');

    // Refusals, word for word.
    const decimal = await refusal(
      client.saveRecipe({
        target,
        noIngredients: false,
        lines: [{ productId: paneer.id, quantity: 1.5 }],
      }),
    );
    expect(decimal.message).toBe('Each amount must be a whole number above 0 (in g, ml or pcs)');
    const none = await refusal(client.saveRecipe({ target, noIngredients: false, lines: [] }));
    expect(none.message).toBe('Add at least one ingredient, or mark it "No ingredients to track"');
    const whole = await refusal(
      client.saveRecipe({ target: `menu:${dishId}`, noIngredients: true, lines: [] }),
    );
    expect(whole.message).toBe(`${dishName} has portions: write a recipe for each portion`);
    const others = (await client.suggestProducts('mi')).filter(
      (p) => !recipeUnitAllowed(p.baseUnit),
    );
    if (others.length > 0) {
      const unit = await refusal(
        client.saveRecipe({
          target,
          noIngredients: false,
          lines: [{ productId: others[0].id, quantity: 5 }],
        }),
      );
      expect(unit.message).toContain('Recipes need ingredients counted in g / ml / pcs');
    }

    const nothing = await client.saveRecipe(recipeRequest(target, true, []));
    expect(nothing).toMatchObject({ status: 'NO_INGREDIENTS', noIngredients: true, lines: [] });
    await client.deleteRecipe(target);
    const after = await client.recipes(false);
    expect(after.entries.find((e) => e.target === target)?.status).toBe('MISSING');
    expect(after.missingCount).toBe(list.missingCount);
  });

  it('suggestions answer a list (empty until two counts and 20 plates)', async () => {
    await ready();
    const suggestions = await client.recipeSuggestions();
    expect(Array.isArray(suggestions)).toBe(true);
    for (const s of suggestions) {
      expect(typeof s.closingCountId).toBe('string');
      expect(Array.isArray(s.lines)).toBe(true);
    }
  });

  it('takes the test section and group out again: the seeded menu is as it was', async () => {
    await ready();
    await cleanUp();
    const menu = await client.menu();
    expect(menu.sections).toEqual(seed.sections);
    expect(menu.extraGroups).toEqual(seed.extraGroups);
    expect(menu.menuPricesIncludeGst).toBe(seed.menuPricesIncludeGst);
  });
});
