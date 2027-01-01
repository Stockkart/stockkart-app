/** Parity: cafe (menu). A render test per menu editor screen, through the screen harness. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ShopMenu } from '../../../api/cafeContracts';
import type { SaveShopMenuRequest } from '../../../api/cafeMenuContracts';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../../test-support/screen-harness';
import { CafeSoldOutScreen } from '../CafeSoldOutScreen';
import { DishFormScreen } from './DishFormScreen';
import { ExtraGroupScreen } from './ExtraGroupScreen';
import { ExtrasScreen } from './ExtrasScreen';
import { testMenu, withDish, withoutDish } from './menuFixtures';
import { dishIn } from './menuOps';

const CAFE = { phase: 'ready' as const, user: USER, shop: { ...SHOP, verticalId: 'cafe' } };
const CASHIER = async () => ({
  role: 'CASHIER',
  owner: false,
  stockCorrection: { canCreate: true, canApprove: false },
});
const clash = () =>
  new ServerRefusal(
    400,
    'Menu revision conflict — reload the menu and try again (expected revision 8)',
  );
const LOT = { id: 'lot1', name: 'Bottled Water', priceToRetail: 20, currentCount: 38 };
const catalog = (menu: ShopMenu) => async () => ({ menu, directStock: [LOT] });

/** `saveMenu` that answers the menu it was sent, one revision on. */
const accept = async (request: SaveShopMenuRequest): Promise<ShopMenu> => ({
  ...testMenu(),
  revision: request.revision + 1,
  sections: request.sections as ShopMenu['sections'],
  extraGroups: (request.extraGroups ?? testMenu().extraGroups) as ShopMenu['extraGroups'],
});

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
const sent = (client: ReturnType<typeof fakeClient>, call = 0): SaveShopMenuRequest =>
  client.saveMenu.mock.calls[call][0] as SaveShopMenuRequest;
const dishSent = (request: SaveShopMenuRequest, id: string) =>
  request.sections.flatMap((s) => s.items).find((d) => d.id === id);

describe('Menu (the owner and managers)', () => {
  it('lists sections and dishes with price, station and sold-out state', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, sellCatalog: catalog(menu) });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    const tikka = await screen.findByTestId('menu-dish-tikka');
    expect(tikka.textContent).toContain('Paneer Tikka');
    expect(tikka.textContent).toContain('Half\u00a0₹\u00a0180\u00a0· Full\u00a0₹\u00a0320');
    expect(screen.getByTestId('menu-dish-coffee').textContent).toContain('₹\u00a0140\u00a0· BAR');
    await waitFor(() =>
      expect(screen.getByTestId('menu-dish-water').textContent).toContain(
        '₹\u00a020\u00a0· No ticket\u00a0· Stock item',
      ),
    );
    expect(screen.getByTestId('soldout-water').textContent).toBe('Sold out');
    expect(screen.getByTestId('menu-stats').textContent).toContain('2\u00a0sections');
    expect(screen.getByTestId('menu-edit-top-bar-title').textContent).toBe('Menu');
  });

  it('sold out stays one tap and keeps the revision the server answers', async () => {
    // A server that keeps the switch: the menu read afterwards has it.
    let stored = testMenu();
    const client = fakeClient({
      menu: async () => stored,
      setMenuAvailability: async (items: Array<{ id: string; available: boolean }>) => {
        stored = withDish(stored, items[0].id, { available: items[0].available });
        return { revision: stored.revision ?? 0 };
      },
      saveMenu: accept,
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('soldout-c65'));
    await waitFor(() =>
      expect(client.setMenuAvailability).toHaveBeenCalledWith([{ id: 'c65', available: false }]),
    );
    await waitFor(() => expect(screen.getByTestId('soldout-c65').textContent).toBe('Sold out'));
    // Read once more to be sure; the server has it, so nothing else is sent.
    await waitFor(() => expect(client.menu).toHaveBeenCalledTimes(2));
    expect(client.saveMenu).not.toHaveBeenCalled();
    // The next save goes out with the new revision and the flag as it is now.
    fireEvent.click(screen.getByTestId('menu-section-s1-more'));
    fireEvent.click(screen.getByTestId('menu-section-rename'));
    type('menu-rename-name-input', 'Snacks');
    fireEvent.click(screen.getByTestId('menu-rename-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).revision).toBe(8);
    expect(sent(client).sections[0].title).toBe('Snacks');
    expect(dishSent(sent(client), 'c65')?.available).toBe(false);
    expect((await screen.findByTestId('menu-banner')).textContent).toContain('Menu saved');
  });

  it('a switch the server answered but did not keep is saved as a menu change', async () => {
    // inventory-api today: 200 and a new revision, the flag untouched.
    let stored = testMenu();
    const client = fakeClient({
      menu: async () => stored,
      setMenuAvailability: async () => {
        stored = { ...stored, revision: (stored.revision ?? 0) + 1 };
        return { revision: stored.revision ?? 0 };
      },
      saveMenu: accept,
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('soldout-c65'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).revision).toBe(8);
    expect(dishSent(sent(client), 'c65')?.available).toBe(false);
    expect(dishSent(sent(client), 'tikka')).toEqual(dishIn(testMenu(), 'tikka')?.dish);
    await waitFor(() => expect(screen.getByTestId('soldout-c65').textContent).toBe('Sold out'));
    expect(screen.queryByTestId('menu-banner')).toBeNull();
  });

  it('a cashier’s switch the server did not keep is said, not shown', async () => {
    let stored = testMenu();
    const client = fakeClient({
      shopAccess: CASHIER,
      menu: async () => stored,
      setMenuAvailability: async () => {
        stored = { ...stored, revision: (stored.revision ?? 0) + 1 };
        return { revision: stored.revision ?? 0 };
      },
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('soldout-c65'));
    const notice = await screen.findByTestId('soldout-not-kept');
    expect(notice.textContent).toContain('The server did not keep the change to Chicken 65.');
    expect(notice.textContent).toContain('Ask the owner or a manager to change it in Menu.');
    expect(screen.getByTestId('soldout-c65').textContent).toContain('On sale');
    expect(client.saveMenu).not.toHaveBeenCalled();
  });

  it('a cashier’s switch the server kept shows at once', async () => {
    let stored = testMenu();
    const client = fakeClient({
      shopAccess: CASHIER,
      menu: async () => stored,
      setMenuAvailability: async (items: Array<{ id: string; available: boolean }>) => {
        stored = withDish(stored, items[0].id, { available: items[0].available });
        return { revision: stored.revision ?? 0 };
      },
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('soldout-c65'));
    await waitFor(() =>
      expect(screen.getByTestId('soldout-c65').textContent).toContain('Sold out'),
    );
    await waitFor(() => expect(client.menu).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('soldout-not-kept')).toBeNull();
  });

  it('a cashier gets the sold-out list only (the server refuses their menu save)', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, shopAccess: CASHIER });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('soldout-intro')).textContent).toContain(
      'Only the owner or a manager can change dishes and prices.',
    );
    expect(await screen.findByTestId('soldout-c65')).toBeTruthy();
    expect(screen.queryByTestId('menu-add-dish')).toBeNull();
    expect(screen.queryByTestId('menu-more')).toBeNull();
    expect(screen.queryByTestId('menu-dish-c65')).toBeNull();
  });

  it('moves a section and deletes one after asking', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('menu-section-s2-more'));
    expect(screen.queryByTestId('menu-section-down')).toBeNull();
    fireEvent.click(screen.getByTestId('menu-section-up'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).sections.map((s) => [s.id, s.sortOrder])).toEqual([
      ['s2', 0],
      ['s1', 1],
    ]);
    await screen.findByTestId('menu-banner');
    fireEvent.click(screen.getByTestId('menu-section-s1-more'));
    fireEvent.click(screen.getByTestId('menu-section-delete'));
    expect(screen.getByTestId('menu-delete-section').textContent).toContain('All its 2 dishes go');
    expect(client.saveMenu).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('menu-delete-section-confirm'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(2));
    expect(sent(client, 1).sections.map((s) => s.id)).toEqual(['s2']);
  });

  it('on a revision clash reloads, puts the change on the fresh menu and says so', async () => {
    const mine = testMenu();
    // Meanwhile someone marked Chicken 65 sold out: the server is at revision 8.
    const theirs = withDish(testMenu(), 'c65', { available: false });
    let reads = 0;
    const client = fakeClient({
      menu: async () => (reads++ === 0 ? mine : theirs),
      saveMenu: async (request: SaveShopMenuRequest) => {
        if (request.revision !== 8) throw clash();
        return accept(request);
      },
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('menu-section-s1-more'));
    fireEvent.click(screen.getByTestId('menu-section-rename'));
    type('menu-rename-name-input', 'Snacks');
    fireEvent.click(screen.getByTestId('menu-rename-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(2));
    expect(sent(client, 0).revision).toBe(7);
    expect(sent(client, 1).revision).toBe(8);
    // Their change survives, the user's is on top of it.
    expect(dishSent(sent(client, 1), 'c65')?.available).toBe(false);
    expect(sent(client, 1).sections[0].title).toBe('Snacks');
    const banner = await screen.findByTestId('menu-banner');
    expect(banner.textContent).toContain('put on the latest menu');
    expect(screen.getByTestId('soldout-c65').textContent).toBe('Sold out');
  });

  it('places a stock item that is not on the menu yet', async () => {
    const menu = withoutDish(testMenu(), 'water');
    const client = fakeClient({
      menu: async () => menu,
      sellCatalog: catalog(menu),
      saveMenu: accept,
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('menu-section-s2-more'));
    fireEvent.click(screen.getByTestId('menu-section-stock'));
    fireEvent.click(await screen.findByTestId('menu-stock-lot1'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    const placed = sent(client).sections[1].items[1];
    expect(placed).toMatchObject({
      name: 'Bottled Water',
      sellMode: 'direct',
      inventoryId: 'lot1',
      sellingPrice: null,
    });
  });

  it('a new section opens the dish form with its name', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('menu-more'));
    fireEvent.click(screen.getByTestId('menu-add-section'));
    fireEvent.click(screen.getByTestId('menu-new-section-next'));
    expect(screen.getByTestId('menu-new-section-name-error').textContent).toBe(
      'Type the section’s name.',
    );
    type('menu-new-section-name-input', 'Desserts');
    fireEvent.click(screen.getByTestId('menu-new-section-next'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeDish', { newSection: 'Desserts' });
  });
});

describe('Dish form', () => {
  it('a new dish: three steps, each says what is missing, then one save', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = {};
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('dish-step')).textContent).toBe('Step 1 of 3');
    // Step 1: name and section.
    fireEvent.click(screen.getByTestId('dish-next'));
    expect(screen.getByTestId('dish-name-error').textContent).toBe('Type the dish’s name.');
    expect(screen.getByTestId('dish-section-error').textContent).toBe(
      'Choose the section this dish goes in.',
    );
    type('dish-name-input', 'Samosa');
    expect(screen.queryByTestId('dish-name-error')).toBeNull();
    fireEvent.click(screen.getByTestId('dish-section-button'));
    fireEvent.click(screen.getByTestId('dish-section-sheet-option-s1'));
    fireEvent.click(screen.getByTestId('dish-food-VEG'));
    fireEvent.click(screen.getByTestId('dish-next'));
    // Step 2: the price.
    expect(screen.getByTestId('dish-step').textContent).toBe('Step 2 of 3');
    fireEvent.click(screen.getByTestId('dish-next'));
    expect(screen.getByTestId('dish-price-error').textContent).toBe('Type a price above 0.');
    type('dish-price-input', '25');
    fireEvent.click(screen.getByTestId('dish-next'));
    // Step 3: station and extras, then save.
    expect(screen.getByTestId('dish-step').textContent).toBe('Step 3 of 3');
    fireEvent.click(screen.getByTestId('dish-extra-addons'));
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    const request = sent(client);
    expect(request.revision).toBe(7);
    const added = request.sections[0].items[2];
    expect(added).toMatchObject({
      name: 'Samosa',
      sellingPrice: 25,
      sellMode: 'menu',
      foodType: 'VEG',
      extraGroupIds: ['addons'],
      available: true,
    });
    expect(added.id).toMatch(/^[0-9a-f-]{36}$/);
    // Everything else went back exactly as it was read.
    expect(request.sections[1]).toEqual({ ...menu.sections[1], sortOrder: 1 });
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('a new dish in a new section, priced by portion: ids as the web makes them', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { newSection: 'Desserts' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    expect(((await screen.findByTestId('dish-new-section-input')) as HTMLInputElement).value).toBe(
      'Desserts',
    );
    type('dish-name-input', 'Gulab Jamun');
    fireEvent.click(screen.getByTestId('dish-next'));
    fireEvent.click(screen.getByTestId('dish-price-mode-portions'));
    type('dish-portion-0-name-input', '2 pieces');
    type('dish-portion-0-price-input', '60');
    fireEvent.click(screen.getByTestId('dish-next'));
    expect(screen.getByTestId('dish-step').textContent).toBe('Step 3 of 3');
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    const section = sent(client).sections[2];
    expect(section).toMatchObject({ title: 'Desserts', sortOrder: 2 });
    expect(section.items[0]).toMatchObject({
      name: 'Gulab Jamun',
      sellingPrice: null,
      rates: [{ id: '2-pieces', name: '2 pieces', price: 60 }],
    });
  });

  it('changing a dish sends the whole menu with only that dish changed', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { dishId: 'tikka' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    expect(((await screen.findByTestId('dish-name-input')) as HTMLInputElement).value).toBe(
      'Paneer Tikka',
    );
    expect(screen.queryByTestId('dish-step')).toBeNull();
    // Rename Half: its id stays. Add a third portion: it gets a new one.
    type('dish-portion-0-name-input', 'Half plate');
    fireEvent.click(screen.getByTestId('dish-portion-add'));
    type('dish-portion-2-name-input', 'Family');
    fireEvent.click(screen.getByTestId('dish-save'));
    expect(screen.getByTestId('dish-portion-2-error').textContent).toBe('Type a price above 0.');
    type('dish-portion-2-price-input', '600');
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    const request = sent(client);
    expect(dishSent(request, 'tikka')).toMatchObject({
      cgst: '2.5',
      sellingPrice: null,
      rates: [
        { id: 'half', name: 'Half plate', price: 180 },
        { id: 'full', name: 'Full', price: 320 },
        { id: 'family', name: 'Family', price: 600 },
      ],
      // Not touched, so sent as it was read: the server keeps what is stored.
      extraGroupIds: null,
    });
    expect(dishSent(request, 'c65')).toEqual(dishIn(menu, 'c65')?.dish);
  });

  it('moves a dish to another section', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('dish-section-button'));
    fireEvent.click(screen.getByTestId('dish-section-sheet-option-s2'));
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).sections.map((s) => s.items.map((d) => d.id))).toEqual([
      ['tikka'],
      ['coffee', 'water', 'c65'],
    ]);
  });

  it('clash, and the dish is still as it was: the edit is put on the fresh menu', async () => {
    const mine = testMenu();
    const theirs = withDish(testMenu(), 'coffee', { sellingPrice: 150 });
    let reads = 0;
    const client = fakeClient({
      menu: async () => (reads++ === 0 ? mine : theirs),
      saveMenu: async (request: SaveShopMenuRequest) => {
        if (request.revision !== 8) throw clash();
        return accept(request);
      },
    });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await screen.findByTestId('dish-price-input');
    type('dish-price-input', '240');
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(2));
    expect(dishSent(sent(client, 1), 'c65')?.sellingPrice).toBe(240);
    expect(dishSent(sent(client, 1), 'coffee')?.sellingPrice).toBe(150);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('clash, and the dish is gone: nothing is written, the edit stays, Save adds it again', async () => {
    const mine = testMenu();
    const theirs = withoutDish(testMenu(), 'c65');
    let reads = 0;
    const client = fakeClient({
      menu: async () => (reads++ === 0 ? mine : theirs),
      saveMenu: async (request: SaveShopMenuRequest) => {
        if (request.revision !== 8) throw clash();
        return accept(request);
      },
    });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await screen.findByTestId('dish-price-input');
    type('dish-price-input', '240');
    type('dish-name-input', 'Chicken 65 Dry');
    fireEvent.click(screen.getByTestId('dish-save'));
    const banner = await screen.findByTestId('dish-banner');
    expect(banner.textContent).toContain(
      'This dish was deleted on another phone or computer while you were here.',
    );
    expect(banner.textContent).toContain(
      'What you typed is still here. Press Save to add it again.',
    );
    expect(client.saveMenu).toHaveBeenCalledTimes(1);
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect((screen.getByTestId('dish-name-input') as HTMLInputElement).value).toBe(
      'Chicken 65 Dry',
    );
    expect((screen.getByTestId('dish-price-input') as HTMLInputElement).value).toBe('240');
    // The user decides: Save again adds it back, on the fresh menu.
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(2));
    expect(sent(client, 1).revision).toBe(8);
    expect(dishSent(sent(client, 1), 'c65')).toMatchObject({
      name: 'Chicken 65 Dry',
      sellingPrice: 240,
    });
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('clash, and someone changed the same field: says which, keeps the edit, never overwrites silently', async () => {
    const mine = testMenu();
    const theirs = withDish(testMenu(), 'c65', { sellingPrice: 260, department: 'TANDOOR' });
    let reads = 0;
    const client = fakeClient({
      menu: async () => (reads++ === 0 ? mine : theirs),
      saveMenu: async (request: SaveShopMenuRequest) => {
        if (request.revision !== 8) throw clash();
        return accept(request);
      },
    });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await screen.findByTestId('dish-price-input');
    type('dish-price-input', '240');
    fireEvent.click(screen.getByTestId('dish-save'));
    const banner = await screen.findByTestId('dish-banner');
    expect(banner.textContent).toContain('Someone else just changed this dish too: price.');
    expect(banner.textContent).toContain('Press Save again to keep yours.');
    expect(client.saveMenu).toHaveBeenCalledTimes(1);
    expect((screen.getByTestId('dish-price-input') as HTMLInputElement).value).toBe('240');
    // What the user did not touch now shows the other person's value.
    expect(screen.getByTestId('dish-station').textContent).toContain('TANDOOR');
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(2));
    expect(dishSent(sent(client, 1), 'c65')).toMatchObject({
      sellingPrice: 240,
      department: 'TANDOOR',
    });
  });

  it('a refusal is shown word for word and the form stays', async () => {
    const menu = testMenu();
    const client = fakeClient({
      menu: async () => menu,
      saveMenu: async () => {
        throw new ServerRefusal(400, 'Duplicate portion name on Paneer Tikka: Half');
      },
    });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await screen.findByTestId('dish-price-input');
    type('dish-price-input', '240');
    fireEvent.click(screen.getByTestId('dish-save'));
    expect((await screen.findByTestId('dish-banner')).textContent).toBe(
      'Duplicate portion name on Paneer Tikka: Half',
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('deletes a dish after asking; the last dish takes its section with it', async () => {
    const menu = withoutDish(testMenu(), 'c65');
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { dishId: 'tikka' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('dish-more'));
    fireEvent.click(screen.getByTestId('dish-delete'));
    expect(screen.getByTestId('dish-delete-ask').textContent).toContain(
      'It is the last dish in Starters, so the section goes too.',
    );
    fireEvent.click(screen.getByTestId('dish-delete-ask-confirm'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).sections.map((s) => s.id)).toEqual(['s2']);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('a stock item: only its section, food type, station and on sale', async () => {
    const menu = testMenu();
    const client = fakeClient({
      menu: async () => menu,
      sellCatalog: catalog(menu),
      saveMenu: accept,
    });
    route.params = { dishId: 'water' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await waitFor(() =>
      expect(screen.getByTestId('dish-stock').textContent).toContain('38 in stock'),
    );
    expect(screen.queryByTestId('dish-name-input')).toBeNull();
    expect(screen.queryByTestId('dish-price-input')).toBeNull();
    expect(screen.queryByTestId('dish-extra-milk')).toBeNull();
    fireEvent.click(screen.getByTestId('dish-on-sale'));
    fireEvent.click(screen.getByTestId('dish-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(dishSent(sent(client), 'water')).toMatchObject({
      available: true,
      sellMode: 'direct',
      inventoryId: 'lot1',
      sellingPrice: null,
    });
  });

  it('asks before leaving with changes not saved', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu });
    route.params = { dishId: 'c65' };
    renderScreen(<DishFormScreen />, { client, state: CAFE });
    await screen.findByTestId('dish-price-input');
    type('dish-price-input', '240');
    fireEvent.click(screen.getByTestId('dish-back'));
    expect(screen.getByTestId('dish-leave').textContent).toContain('Leave without saving?');
    expect(navigation.goBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('dish-leave-confirm'));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});

describe('Extras', () => {
  it('lists the groups with their rule and where they are offered', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu });
    renderScreen(<ExtrasScreen />, { client, state: CAFE });
    const milk = await screen.findByTestId('extras-milk');
    expect(milk.textContent).toContain('Must choose 1: Dairy milk, Oat milk +₹\u00a040');
    expect(milk.textContent).toContain('On\u00a01\u00a0dish');
    fireEvent.click(milk);
    expect(navigation.navigate).toHaveBeenCalledWith('CafeExtraGroup', { groupId: 'milk' });
  });

  it('a group other dishes use says it is shared; saving keeps every id', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { groupId: 'milk' };
    renderScreen(<ExtraGroupScreen />, { client, state: CAFE });
    const shared = await screen.findByTestId('group-shared');
    expect(shared.textContent).toContain('Shared with 1 dish');
    expect(shared.textContent).toContain('A change here changes it for all of them: Cold Coffee.');
    type('group-option-1-price-input', '50');
    fireEvent.click(screen.getByTestId('group-option-add'));
    type('group-option-2-name-input', 'Soy milk');
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).extraGroups?.[0]).toEqual({
      id: 'milk',
      name: 'Milk',
      required: true,
      min: 1,
      max: 1,
      options: [
        { id: 'dairy', name: 'Dairy milk', price: 0, foodType: 'VEG', available: true },
        { id: 'oat', name: 'Oat milk', price: 50, foodType: 'VEG', available: true },
        { name: 'Soy milk', price: 0, foodType: 'NONE', available: true },
      ],
    });
    // The dishes were sent back as they were read.
    expect(sent(client).sections).toEqual(menu.sections);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('a new group: says what is missing, then is sent without an id', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = {};
    renderScreen(<ExtraGroupScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('group-save'));
    expect(screen.getByTestId('group-name-error').textContent).toBe('Type the group’s name.');
    expect(screen.getByTestId('group-options-error').textContent).toBe('Add at least one option.');
    type('group-name-input', 'Sauce');
    type('group-option-0-name-input', 'Mint');
    type('group-option-1-name-input', 'Chilli');
    type('group-option-1-price-input', '10');
    fireEvent.click(screen.getByTestId('group-required'));
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).extraGroups?.[2]).toEqual({
      name: 'Sauce',
      required: true,
      min: 1,
      max: 1,
      options: [
        { name: 'Mint', price: 0, foodType: 'NONE', available: true },
        { name: 'Chilli', price: 10, foodType: 'NONE', available: true },
      ],
    });
  });

  it('deleting a group dishes offer says which, and takes it off them', async () => {
    const menu = testMenu();
    const client = fakeClient({ menu: async () => menu, saveMenu: accept });
    route.params = { groupId: 'milk' };
    renderScreen(<ExtraGroupScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('group-more'));
    fireEvent.click(screen.getByTestId('group-delete'));
    expect(screen.getByTestId('group-delete-ask').textContent).toContain(
      'It is also taken off the dishes that offer it: Cold Coffee.',
    );
    fireEvent.click(screen.getByTestId('group-delete-ask-confirm'));
    await waitFor(() => expect(client.saveMenu).toHaveBeenCalledTimes(1));
    expect(sent(client).extraGroups?.map((g) => g.id)).toEqual(['addons']);
    expect(dishSent(sent(client), 'coffee')?.extraGroupIds).toEqual(['addons']);
  });
});
