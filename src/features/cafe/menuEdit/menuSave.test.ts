import { describe, expect, it, vi } from 'vitest';

import type { ShopMenu } from '../../../api/cafeContracts';
import type { SaveShopMenuRequest } from '../../../api/cafeMenuContracts';
import { NotReachable, ServerRefusal } from '../../../api/transport';
import { at, testMenu, withDish, withoutDish } from './menuFixtures';
import { dishIn, type MenuOp } from './menuOps';
import { isRevisionClash, saveMenuOp } from './menuSave';
import { outcomeText } from './menuWords';

const clash = (expected: number) =>
  new ServerRefusal(
    400,
    `Menu revision conflict — reload the menu and try again (expected revision ${expected})`,
  );

/** A server that holds `stored` and refuses a save made from another revision. */
function server(stored: ShopMenu) {
  let menu = stored;
  const save = vi.fn(async (request: SaveShopMenuRequest): Promise<ShopMenu> => {
    if (request.revision !== menu.revision) throw clash(menu.revision ?? 0);
    menu = {
      ...menu,
      revision: (menu.revision ?? 0) + 1,
      sections: request.sections as ShopMenu['sections'],
    };
    return menu;
  });
  const load = vi.fn(async () => menu);
  return { save, load, now: () => menu };
}

const priceTo = (price: number): MenuOp => {
  const found = at(testMenu(), 'c65');
  return {
    kind: 'editDish',
    dishId: 'c65',
    base: found.dish,
    next: { ...found.dish, sellingPrice: price },
    fromSectionId: 's1',
    toSectionId: 's1',
  };
};

describe('isRevisionClash', () => {
  it('knows the server’s two refusals of an old copy, and nothing else', () => {
    expect(isRevisionClash(clash(8))).toBe(true);
    expect(
      isRevisionClash(
        new ServerRefusal(400, 'Menu revision missing — reload the menu and try again'),
      ),
    ).toBe(true);
    expect(isRevisionClash(new ServerRefusal(400, 'Menu item name is required for id: x'))).toBe(
      false,
    );
    expect(isRevisionClash(new ServerRefusal(409, clash(8).message))).toBe(false);
    expect(isRevisionClash(new Error('x'))).toBe(false);
  });
});

describe('saveMenuOp', () => {
  it('saves the whole menu with the revision it was read at', async () => {
    const io = server(testMenu());
    const outcome = await saveMenuOp(io, testMenu(), priceTo(240));
    expect(outcome).toMatchObject({ kind: 'saved', reapplied: false });
    expect(io.save).toHaveBeenCalledTimes(1);
    expect(io.save.mock.calls[0][0].revision).toBe(7);
    expect(io.load).not.toHaveBeenCalled();
    expect(dishIn(io.now(), 'c65')?.dish.sellingPrice).toBe(240);
  });

  it('on a clash reads the menu again, puts the same change on it and saves once more', async () => {
    // Someone else marked Paneer Tikka sold out and repriced Cold Coffee in the meantime.
    const theirs = withDish(withDish(testMenu(), 'tikka', { available: false }), 'coffee', {
      sellingPrice: 150,
    });
    const io = server(theirs);
    const outcome = await saveMenuOp(io, testMenu(), priceTo(240));
    expect(outcome).toMatchObject({ kind: 'saved', reapplied: true });
    expect(io.save).toHaveBeenCalledTimes(2);
    expect(io.load).toHaveBeenCalledTimes(1);
    expect(io.save.mock.calls[1][0].revision).toBe(9);
    // Their changes are still there, and so is the user's.
    expect(dishIn(io.now(), 'tikka')?.dish.available).toBe(false);
    expect(dishIn(io.now(), 'coffee')?.dish.sellingPrice).toBe(150);
    expect(dishIn(io.now(), 'c65')?.dish.sellingPrice).toBe(240);
  });

  it('on a clash where the dish is gone writes nothing and says so', async () => {
    const io = server(withoutDish(testMenu(), 'c65'));
    const outcome = await saveMenuOp(io, testMenu(), priceTo(240));
    expect(outcome).toMatchObject({ kind: 'stopped', problem: { kind: 'dishGone' } });
    expect(outcome.menu.revision).toBe(8);
    expect(io.save).toHaveBeenCalledTimes(1);
    expect(outcomeText(outcome)?.title).toContain('deleted on another phone or computer');
  });

  it('on a clash where the same field was changed writes nothing and names the field', async () => {
    const io = server(withDish(testMenu(), 'c65', { sellingPrice: 260 }));
    const outcome = await saveMenuOp(io, testMenu(), priceTo(240));
    expect(outcome).toMatchObject({
      kind: 'stopped',
      problem: { kind: 'dishChanged', fields: ['price'] },
    });
    expect(io.save).toHaveBeenCalledTimes(1);
    expect(dishIn(io.now(), 'c65')?.dish.sellingPrice).toBe(260);
    const text = outcomeText(outcome);
    expect(text?.title).toBe('Someone else just changed this dish too: price.');
    expect(text?.line).toContain('what you typed is still here');
  });

  it('tries the fresh copy once only: a second clash comes back in plain words', async () => {
    const load = vi.fn(async () => withDish(testMenu(), 'tikka', { available: false }));
    const save = vi.fn(async () => {
      throw clash(99);
    });
    const outcome = await saveMenuOp({ load, save }, testMenu(), priceTo(240));
    expect(outcome.kind).toBe('failed');
    expect(save).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(1);
    const text = outcomeText(outcome);
    expect(text?.title).toBe('The menu is being changed on another phone or computer right now.');
    expect(JSON.stringify(text)).not.toContain('revision');
  });

  it('shows any other refusal word for word and does not reload', async () => {
    const load = vi.fn(async () => testMenu());
    const save = vi.fn(async () => {
      throw new ServerRefusal(400, 'Menu item selling price must be positive for: Chicken 65');
    });
    const outcome = await saveMenuOp({ load, save }, testMenu(), priceTo(240));
    expect(outcomeText(outcome)?.title).toBe(
      'Menu item selling price must be positive for: Chicken 65',
    );
    expect(load).not.toHaveBeenCalled();
  });

  it('a reload that fails keeps the edit and reports the failure', async () => {
    const save = vi.fn(async () => {
      throw clash(8);
    });
    const load = vi.fn(async () => {
      throw new NotReachable('CONNECTION');
    });
    const outcome = await saveMenuOp({ load, save }, testMenu(), priceTo(240));
    expect(outcome.kind).toBe('failed');
    expect(outcome.menu.revision).toBe(7);
  });

  it('a save whose answer was lost is not sent twice on the next try', async () => {
    const add: MenuOp = {
      kind: 'addDish',
      sectionId: 's2',
      dish: { id: 'new1', name: 'Samosa', sellingPrice: 25, sellMode: 'menu' },
    };
    const io = server(testMenu());
    // The first try reached the server, the answer did not reach the phone.
    await io.save({ ...(await saveRequestOf(add)) });
    io.save.mockClear();
    const outcome = await saveMenuOp(io, testMenu(), add);
    // Clash (the phone's copy is old) → reload → the dish is already there → nothing more to send.
    expect(outcome).toMatchObject({ kind: 'saved', reapplied: true });
    expect(io.save).toHaveBeenCalledTimes(1);
    expect(io.now().sections[1].items.filter((d) => d.id === 'new1')).toHaveLength(1);
  });
});

async function saveRequestOf(op: MenuOp): Promise<SaveShopMenuRequest> {
  let sent: SaveShopMenuRequest | null = null;
  await saveMenuOp(
    {
      load: async () => testMenu(),
      save: async (request) => {
        sent = request;
        return testMenu();
      },
    },
    testMenu(),
    op,
  );
  if (!sent) throw new Error('nothing sent');
  return sent;
}
