import { describe, expect, it } from 'vitest';

import type { MenuItem } from '../../../api/cafeContracts';
import type { SaveMenuItem } from '../../../api/cafeMenuContracts';
import { at, groupsOf, testMenu, withDish, withoutDish } from './menuFixtures';
import {
  applyOp,
  changedFields,
  dishIn,
  dishesUsing,
  draftOfMenu,
  toSaveRequest,
  withAvailability,
  type Applied,
  type MenuOp,
} from './menuOps';

const dish = (id: string): MenuItem => at(testMenu(), id).dish;
const ok = (applied: Applied) => {
  if (!applied.ok) throw new Error(`stopped: ${applied.problem.kind}`);
  return applied;
};
const stopped = (applied: Applied) => {
  if (applied.ok) throw new Error('applied');
  return applied.problem;
};
const names = (applied: Applied) =>
  ok(applied).next.sections.map((s) => [s.title, s.items.map((d) => d.name)]);
const NEW: SaveMenuItem = { id: 'new1', name: 'Samosa', sellingPrice: 25, sellMode: 'menu' };
const edit = (id: string, patch: Partial<SaveMenuItem>, to?: string): MenuOp => {
  const found = at(testMenu(), id);
  return {
    kind: 'editDish',
    dishId: id,
    base: found.dish,
    next: { ...found.dish, ...patch },
    fromSectionId: found.sectionId,
    toSectionId: to ?? found.sectionId,
  };
};

describe('the save request', () => {
  it('sends every section in order with the revision, the GST choice and the groups', () => {
    const request = toSaveRequest(draftOfMenu(testMenu()));
    expect(request.revision).toBe(7);
    expect(request.sections.map((s) => [s.id, s.sortOrder])).toEqual([
      ['s1', 0],
      ['s2', 1],
    ]);
    expect(request.menuPricesIncludeGst).toBe(true);
    expect(request.extraGroups?.map((g) => g.id)).toEqual(['milk', 'addons']);
  });

  it('fields the phone does not edit ride along untouched', () => {
    const request = toSaveRequest(draftOfMenu(testMenu()));
    expect(request.sections[0].items[0]).toMatchObject({ cgst: '2.5', sgst: '2.5' });
    expect(request.sections[0].items[0].extraGroupIds).toBeNull();
  });

  it('leaves out the groups and the GST choice a menu never had, so the server keeps its own', () => {
    const request = toSaveRequest(
      draftOfMenu({ id: null, revision: null, sections: [], extraGroups: null }),
    );
    expect(request).toEqual({ revision: 0, sections: [] });
  });

  it('a blank section title is saved as Untitled, as the web does', () => {
    const menu = testMenu();
    menu.sections[0].title = '  ';
    expect(toSaveRequest(draftOfMenu(menu)).sections[0].title).toBe('Untitled');
  });
});

describe('add a dish', () => {
  it('goes to the end of its section', () => {
    const applied = applyOp(testMenu(), { kind: 'addDish', sectionId: 's2', dish: NEW });
    expect(names(applied)[1]).toEqual(['Drinks', ['Cold Coffee', 'Bottled Water', 'Samosa']]);
    expect(ok(applied).changed).toBe(true);
  });

  it('makes its new section at the end of the menu', () => {
    const applied = applyOp(testMenu(), {
      kind: 'addDish',
      sectionId: 'sx',
      newSection: { id: 'sx', title: ' Snacks ' },
      dish: NEW,
    });
    expect(names(applied)[2]).toEqual(['Snacks', ['Samosa']]);
    expect(toSaveRequest(ok(applied).next).sections[2].sortOrder).toBe(2);
  });

  it('changes nothing when the dish is already there (a save whose answer was lost)', () => {
    const once = ok(applyOp(testMenu(), { kind: 'addDish', sectionId: 's2', dish: NEW }));
    const fresh = { ...testMenu(), revision: 8, sections: once.next.sections as never };
    const again = ok(applyOp(fresh, { kind: 'addDish', sectionId: 's2', dish: NEW }));
    expect(again.changed).toBe(false);
  });

  it('stops when its section is gone', () => {
    const fresh = { ...testMenu(), sections: testMenu().sections.slice(0, 1) };
    expect(stopped(applyOp(fresh, { kind: 'addDish', sectionId: 's2', dish: NEW }))).toEqual({
      kind: 'sectionGone',
    });
  });
});

describe('edit a dish', () => {
  it('writes only the fields the user changed', () => {
    const applied = ok(applyOp(testMenu(), edit('c65', { sellingPrice: 240 })));
    const saved = applied.next.sections[0].items[1];
    expect(saved).toMatchObject({ name: 'Chicken 65', sellingPrice: 240, cgst: '2.5' });
    expect(applied.next.sections[1]).toEqual(draftOfMenu(testMenu()).sections[1]);
  });

  it('keeps what someone else changed in other fields (three-way merge)', () => {
    const fresh = withDish(testMenu(), 'c65', { department: 'TANDOOR', available: false });
    const saved = ok(applyOp(fresh, edit('c65', { sellingPrice: 240 }))).next.sections[0].items[1];
    expect(saved).toMatchObject({ sellingPrice: 240, department: 'TANDOOR', available: false });
  });

  it('stops when someone else changed the same field to something else', () => {
    const fresh = withDish(testMenu(), 'c65', { sellingPrice: 260, name: 'Chicken 65 Dry' });
    const problem = stopped(applyOp(fresh, edit('c65', { sellingPrice: 240 })));
    expect(problem).toMatchObject({ kind: 'dishChanged', fields: ['price'] });
    expect(problem.kind === 'dishChanged' && problem.fresh.name).toBe('Chicken 65 Dry');
  });

  it('is fine when both made the same change', () => {
    const fresh = withDish(testMenu(), 'c65', { sellingPrice: 240 });
    expect(ok(applyOp(fresh, edit('c65', { sellingPrice: 240 }))).changed).toBe(false);
  });

  it('stops when the dish is gone', () => {
    expect(stopped(applyOp(withoutDish(testMenu(), 'c65'), edit('c65', { name: 'X' })))).toEqual({
      kind: 'dishGone',
    });
  });

  it('moves the dish to another section, at its end', () => {
    const applied = applyOp(testMenu(), edit('c65', {}, 's2'));
    expect(names(applied)).toEqual([
      ['Starters', ['Paneer Tikka']],
      ['Drinks', ['Cold Coffee', 'Bottled Water', 'Chicken 65']],
    ]);
  });

  it('moves it into a new section, and a section left empty goes', () => {
    const op = edit('coffee', {}, 'sx');
    const one = testMenu();
    one.sections[1].items = one.sections[1].items.slice(0, 1);
    const applied = applyOp(one, {
      ...op,
      newSection: { id: 'sx', title: 'Cold drinks' },
    } as MenuOp);
    expect(names(applied)).toEqual([
      ['Starters', ['Paneer Tikka', 'Chicken 65']],
      ['Cold drinks', ['Cold Coffee']],
    ]);
  });

  it('stops when the section it should move to is gone', () => {
    const fresh = { ...testMenu(), sections: testMenu().sections.slice(0, 1) };
    expect(stopped(applyOp(fresh, edit('c65', {}, 's2')))).toEqual({ kind: 'sectionGone' });
  });

  it('a portion renamed keeps its id, and that is a price change', () => {
    const rates = [
      { id: 'half', name: 'Half plate', price: 180 },
      { id: 'full', name: 'Full', price: 320 },
    ];
    expect(changedFields(dish('tikka'), { ...dish('tikka'), rates })).toEqual(['price']);
  });

  it('"not set" and never set are the same thing', () => {
    const base = dish('c65');
    expect(
      changedFields(base, {
        ...base,
        description: '',
        photoKey: '',
        spicy: false,
        extraGroupIds: [],
        department: '',
      }),
    ).toEqual([]);
    expect(changedFields(base, { ...base, foodType: 'NONE' })).toEqual(['foodType']);
  });
});

describe('delete and reorder dishes', () => {
  it('deletes the dish; the section goes with its last dish', () => {
    expect(names(applyOp(testMenu(), { kind: 'deleteDish', dishId: 'c65' }))[0]).toEqual([
      'Starters',
      ['Paneer Tikka'],
    ]);
    const one = withoutDish(testMenu(), 'c65');
    expect(names(applyOp(one, { kind: 'deleteDish', dishId: 'tikka' }))).toEqual([
      ['Drinks', ['Cold Coffee', 'Bottled Water']],
    ]);
  });

  it('a dish already deleted is not an error', () => {
    const applied = ok(
      applyOp(withoutDish(testMenu(), 'c65'), { kind: 'deleteDish', dishId: 'c65' }),
    );
    expect(applied.changed).toBe(false);
  });

  it('moves a dish up or down in its section; at the edge nothing changes', () => {
    expect(names(applyOp(testMenu(), { kind: 'moveDish', dishId: 'c65', by: -1 }))[0]).toEqual([
      'Starters',
      ['Chicken 65', 'Paneer Tikka'],
    ]);
    expect(ok(applyOp(testMenu(), { kind: 'moveDish', dishId: 'c65', by: 1 })).changed).toBe(false);
    expect(
      stopped(applyOp(withoutDish(testMenu(), 'c65'), { kind: 'moveDish', dishId: 'c65', by: -1 })),
    ).toEqual({ kind: 'dishGone' });
  });
});

describe('sections', () => {
  const rename: MenuOp = {
    kind: 'renameSection',
    sectionId: 's1',
    from: 'Starters',
    title: ' Snacks ',
  };

  it('renames', () => {
    expect(names(applyOp(testMenu(), rename))[0][0]).toBe('Snacks');
  });

  it('stops when the section is gone or was renamed to something else', () => {
    const gone = { ...testMenu(), sections: testMenu().sections.slice(1) };
    expect(stopped(applyOp(gone, rename))).toEqual({ kind: 'sectionGone' });
    const other = testMenu();
    other.sections[0].title = 'Small plates';
    expect(stopped(applyOp(other, rename))).toEqual({
      kind: 'sectionRenamed',
      title: 'Small plates',
    });
    const sameName = testMenu();
    sameName.sections[0].title = 'Snacks';
    expect(ok(applyOp(sameName, rename)).changed).toBe(false);
  });

  it('moves a section up or down', () => {
    const applied = applyOp(testMenu(), { kind: 'moveSection', sectionId: 's2', by: -1 });
    expect(names(applied).map((s) => s[0])).toEqual(['Drinks', 'Starters']);
    expect(toSaveRequest(ok(applied).next).sections.map((s) => s.sortOrder)).toEqual([0, 1]);
    expect(ok(applyOp(testMenu(), { kind: 'moveSection', sectionId: 's2', by: 1 })).changed).toBe(
      false,
    );
  });

  it('deletes a section with the dishes the user saw in it', () => {
    const op: MenuOp = { kind: 'deleteSection', sectionId: 's1', dishIds: ['tikka', 'c65'] };
    expect(names(applyOp(testMenu(), op)).map((s) => s[0])).toEqual(['Drinks']);
    const gone = { ...testMenu(), sections: testMenu().sections.slice(1) };
    expect(ok(applyOp(gone, op)).changed).toBe(false);
  });

  it('does not delete a section someone just added a dish to', () => {
    const grown = testMenu();
    grown.sections[0].items.push({ id: 'n', name: 'Hara Bhara Kebab', sellingPrice: 150 });
    expect(
      stopped(
        applyOp(grown, { kind: 'deleteSection', sectionId: 's1', dishIds: ['tikka', 'c65'] }),
      ),
    ).toEqual({ kind: 'sectionGrew', names: ['Hara Bhara Kebab'] });
  });

  it('sets one kitchen station on every dish of a section', () => {
    const applied = ok(
      applyOp(testMenu(), { kind: 'sectionStation', sectionId: 's1', station: 'TANDOOR' }),
    );
    expect(applied.next.sections[0].items.map((d) => d.department)).toEqual(['TANDOOR', 'TANDOOR']);
    expect(
      ok(applyOp(testMenu(), { kind: 'sectionStation', sectionId: 's1', station: '' })).changed,
    ).toBe(false);
  });
});

describe('extras groups', () => {
  const sauce = {
    name: 'Sauce',
    required: false,
    min: 0,
    max: 1,
    options: [{ name: 'Mint', price: 0 }],
  };

  it('adds a new group without an id (the server makes it)', () => {
    const applied = ok(applyOp(testMenu(), { kind: 'saveGroup', base: null, next: sauce }));
    expect(applied.next.extraGroups?.map((g) => g.id)).toEqual(['milk', 'addons', undefined]);
  });

  it('changes nothing when that very group is already there (a lost answer)', () => {
    const fresh = testMenu();
    fresh.extraGroups?.push({
      ...sauce,
      id: 'sauce',
      options: [{ id: 'mint', name: 'Mint', price: 0 }],
    });
    expect(ok(applyOp(fresh, { kind: 'saveGroup', base: null, next: sauce })).changed).toBe(false);
  });

  it('changes a saved group and keeps its id', () => {
    const base = groupsOf(testMenu())[0];
    const next = { ...base, name: 'Choice of milk' };
    const applied = ok(applyOp(testMenu(), { kind: 'saveGroup', base, next }));
    expect(applied.next.extraGroups?.[0]).toMatchObject({ id: 'milk', name: 'Choice of milk' });
  });

  it('stops when the group is gone or was changed by someone else', () => {
    const base = groupsOf(testMenu())[0];
    const next = { ...base, name: 'Choice of milk' };
    const gone = { ...testMenu(), extraGroups: groupsOf(testMenu()).slice(1) };
    expect(stopped(applyOp(gone, { kind: 'saveGroup', base, next }))).toEqual({
      kind: 'groupGone',
    });
    const other = testMenu();
    groupsOf(other)[0].max = 2;
    expect(stopped(applyOp(other, { kind: 'saveGroup', base, next })).kind).toBe('groupChanged');
  });

  it('deleting a group takes it off the dishes that offer it', () => {
    expect(dishesUsing(testMenu(), 'milk')).toEqual(['Cold Coffee']);
    const applied = ok(applyOp(testMenu(), { kind: 'deleteGroup', groupId: 'milk' }));
    expect(applied.next.extraGroups?.map((g) => g.id)).toEqual(['addons']);
    expect(applied.next.sections[1].items[0].extraGroupIds).toEqual(['addons']);
    // A dish that never named a group keeps its null (the server keeps what is stored).
    expect(applied.next.sections[0].items[0].extraGroupIds).toBeNull();
    expect(ok(applyOp(testMenu(), { kind: 'deleteGroup', groupId: 'nope' })).changed).toBe(false);
  });
});

describe('the menu itself', () => {
  it('prices include GST or not', () => {
    const applied = ok(applyOp(testMenu(), { kind: 'pricesIncludeGst', value: false }));
    expect(toSaveRequest(applied.next).menuPricesIncludeGst).toBe(false);
    expect(ok(applyOp(testMenu(), { kind: 'pricesIncludeGst', value: true })).changed).toBe(false);
  });

  it('withAvailability flips one dish and takes the server’s revision', () => {
    const menu = withAvailability(testMenu(), 'c65', false, 9);
    expect(menu.revision).toBe(9);
    expect(dishIn(menu, 'c65')?.dish.available).toBe(false);
    expect(dishIn(menu, 'tikka')?.dish.available).toBe(true);
  });
});
