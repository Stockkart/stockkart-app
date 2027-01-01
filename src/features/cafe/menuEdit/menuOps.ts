/**
 * One change to the cafe menu, kept as an OPERATION and applied to whatever copy of the menu is
 * the latest. The server saves the whole menu (`PUT /shops/me/menu` with the `revision` it was
 * read at), so a phone that sent back its own stale copy would wipe what someone else just saved.
 * Instead the phone remembers what the user did ("rename this section", "this dish: price 220 →
 * 240") and applies that to a fresh copy:
 *
 * - a dish edit is a three-way merge per field: only what the user changed is written; a field
 *   somebody else changed in the meantime is kept unless the user changed the same field to
 *   something else, and then nothing is written and the caller is told which fields;
 * - a thing the operation needs that is gone (the dish, its section, the group) stops it;
 * - an operation that is already true on the fresh copy (the dish is already there, the section
 *   is already gone) changes nothing, so a retry after a lost answer never saves twice.
 *
 * Pure: no React, no network. `menuSave.ts` runs these against the server.
 */
import type { ExtraGroup, MenuItem, ShopMenu } from '../../../api/cafeContracts';
import type {
  SaveExtraGroup,
  SaveExtraOption,
  SaveMenuItem,
  SaveMenuSection,
  SaveShopMenuRequest,
} from '../../../api/cafeMenuContracts';

/** The menu while it is being changed: what the next save sends. */
export interface DraftMenu {
  revision: number;
  sections: SaveMenuSection[];
  /** Null = the server has none and none was added: a save leaves them out. */
  extraGroups: SaveExtraGroup[] | null;
  menuPricesIncludeGst: boolean | null;
}

export type DishField =
  | 'name'
  | 'price'
  | 'station'
  | 'foodType'
  | 'spicy'
  | 'description'
  | 'photo'
  | 'extras'
  | 'onSale';

export type MenuOp =
  /** A new dish (or a stock lot placed on the menu) at the end of a section, new or not. */
  | {
      kind: 'addDish';
      sectionId: string;
      newSection?: { id: string; title: string };
      dish: SaveMenuItem;
    }
  /** `base` is the dish as the form opened it; `next` is what the user made of it. */
  | {
      kind: 'editDish';
      dishId: string;
      base: SaveMenuItem;
      next: SaveMenuItem;
      fromSectionId: string;
      toSectionId: string;
      newSection?: { id: string; title: string };
    }
  | { kind: 'deleteDish'; dishId: string }
  | { kind: 'moveDish'; dishId: string; by: -1 | 1 }
  | { kind: 'renameSection'; sectionId: string; from: string; title: string }
  | { kind: 'moveSection'; sectionId: string; by: -1 | 1 }
  /** `dishIds` are the dishes the user saw in it when they confirmed. */
  | { kind: 'deleteSection'; sectionId: string; dishIds: string[] }
  | { kind: 'sectionStation'; sectionId: string; station: string }
  /** `base` null = a new group. */
  | { kind: 'saveGroup'; base: ExtraGroup | null; next: SaveExtraGroup }
  /** Also takes the group off every dish that has it (the server refuses a group still in use). */
  | { kind: 'deleteGroup'; groupId: string }
  | { kind: 'pricesIncludeGst'; value: boolean };

export type OpProblem =
  | { kind: 'dishGone' }
  | { kind: 'sectionGone' }
  | { kind: 'groupGone' }
  /** Someone changed the same fields of the dish to something else. `fresh` is their dish. */
  | { kind: 'dishChanged'; fields: DishField[]; fresh: SaveMenuItem }
  /** Someone renamed the section to something else. */
  | { kind: 'sectionRenamed'; title: string }
  /** Someone added dishes to the section the user is deleting. */
  | { kind: 'sectionGrew'; names: string[] }
  | { kind: 'groupChanged'; fresh: ExtraGroup };

export type Applied =
  | {
      ok: true;
      next: DraftMenu;
      /** False when the menu already is what the operation asks. */ changed: boolean;
    }
  | { ok: false; problem: OpProblem };

export function draftOfMenu(menu: ShopMenu): DraftMenu {
  return {
    revision: menu.revision ?? 0,
    sections: (menu.sections ?? []).map((s) => ({ ...s, items: s.items ?? [] })),
    extraGroups: menu.extraGroups ?? null,
    menuPricesIncludeGst: menu.menuPricesIncludeGst ?? null,
  };
}

/**
 * What `PUT /shops/me/menu` is sent: every section in order (`sortOrder` = its place), the GST
 * choice as loaded, the groups as loaded when there are any (left out = the server keeps its own).
 */
export function toSaveRequest(draft: DraftMenu): SaveShopMenuRequest {
  return {
    revision: draft.revision,
    sections: draft.sections.map((s, i) => ({
      ...s,
      sortOrder: i,
      title: s.title.trim() || 'Untitled',
    })),
    ...(draft.menuPricesIncludeGst == null
      ? {}
      : { menuPricesIncludeGst: draft.menuPricesIncludeGst }),
    ...(draft.extraGroups ? { extraGroups: draft.extraGroups } : {}),
  };
}

// --- comparing ---

const station = (raw: string | null | undefined) => {
  const s = (raw ?? '').trim().toUpperCase();
  return s === '' ? 'KITCHEN' : s;
};

/** A dish's editable fields in one comparable shape ("not set" and never set are the same). */
function fieldsOf(dish: SaveMenuItem): Record<DishField, string> {
  const rates = (dish.rates ?? []).map((r) => [r.id, r.name.trim(), Number(r.price) || 0]);
  return {
    name: dish.name.trim(),
    price: JSON.stringify(rates.length > 0 ? rates : dish.sellingPrice ?? null),
    station: station(dish.department),
    foodType: dish.foodType && dish.foodType !== 'NONE' ? dish.foodType : '',
    spicy: dish.spicy === true ? 'y' : '',
    description: (dish.description ?? '').trim(),
    photo: dish.photoKey ?? '',
    extras: JSON.stringify(dish.extraGroupIds ?? []),
    onSale: dish.available === false ? '' : 'y',
  };
}

const DISH_FIELDS: readonly DishField[] = [
  'name',
  'price',
  'station',
  'foodType',
  'spicy',
  'description',
  'photo',
  'extras',
  'onSale',
];

/** The fields that differ between two versions of a dish. */
export function changedFields(a: SaveMenuItem, b: SaveMenuItem): DishField[] {
  const fa = fieldsOf(a);
  const fb = fieldsOf(b);
  return DISH_FIELDS.filter((f) => fa[f] !== fb[f]);
}

function copyField(into: SaveMenuItem, from: SaveMenuItem, field: DishField): void {
  switch (field) {
    case 'name':
      into.name = from.name;
      break;
    case 'price':
      into.sellingPrice = from.sellingPrice;
      into.rates = from.rates;
      break;
    case 'station':
      into.department = from.department;
      break;
    case 'foodType':
      into.foodType = from.foodType;
      break;
    case 'spicy':
      into.spicy = from.spicy;
      break;
    case 'description':
      into.description = from.description;
      break;
    case 'photo':
      into.photoKey = from.photoKey;
      break;
    case 'extras':
      into.extraGroupIds = from.extraGroupIds;
      break;
    case 'onSale':
      into.available = from.available;
      break;
  }
}

function groupShape(group: SaveExtraGroup | ExtraGroup): string {
  return JSON.stringify([
    group.name.trim(),
    group.required,
    group.min,
    group.max,
    (group.options as SaveExtraOption[]).map((o) => [
      o.id ?? '',
      o.name.trim(),
      Number(o.price) || 0,
      o.foodType && o.foodType !== 'NONE' ? o.foodType : '',
      o.available !== false,
    ]),
  ]);
}

/** A new group's shape without ids: has the fresh menu got this very group already? */
function groupShapeNoIds(group: SaveExtraGroup | ExtraGroup): string {
  return groupShape({
    ...group,
    options: (group.options as SaveExtraOption[]).map((o) => ({ ...o, id: undefined })),
  });
}

// --- finding ---

function findDish(draft: DraftMenu, dishId: string) {
  for (let s = 0; s < draft.sections.length; s++) {
    const i = draft.sections[s].items.findIndex((d) => d.id === dishId);
    if (i >= 0) return { s, i, dish: draft.sections[s].items[i] };
  }
  return null;
}

/** A section with no dish left is dropped, as the web does (it never keeps an empty section). */
function withoutEmpty(sections: SaveMenuSection[]): SaveMenuSection[] {
  return sections.filter((s) => s.items.length > 0);
}

function swap<T>(list: readonly T[], at: number, by: -1 | 1): T[] | null {
  const to = at + by;
  if (to < 0 || to >= list.length) return null;
  const out = [...list];
  [out[at], out[to]] = [out[to], out[at]];
  return out;
}

const same = (draft: DraftMenu): Applied => ({ ok: true, next: draft, changed: false });
const done = (next: DraftMenu): Applied => ({ ok: true, next, changed: true });
const stop = (problem: OpProblem): Applied => ({ ok: false, problem });

/** The menu with a dish put at the end of a section, the section made when it is new. */
function placed(
  sections: SaveMenuSection[],
  sectionId: string,
  newSection: { id: string; title: string } | undefined,
  dish: SaveMenuItem,
): SaveMenuSection[] | null {
  if (sections.some((s) => s.id === sectionId)) {
    return sections.map((s) => (s.id === sectionId ? { ...s, items: [...s.items, dish] } : s));
  }
  if (!newSection || newSection.id !== sectionId) return null;
  return [
    ...sections,
    {
      id: newSection.id,
      title: newSection.title.trim(),
      sortOrder: sections.length,
      items: [dish],
    },
  ];
}

/** `op` applied to `menu`: the menu to save, "nothing to do", or why it cannot be applied. */
export function applyOp(menu: ShopMenu, op: MenuOp): Applied {
  const draft = draftOfMenu(menu);
  switch (op.kind) {
    case 'addDish': {
      if (findDish(draft, op.dish.id)) return same(draft);
      const sections = placed(draft.sections, op.sectionId, op.newSection, op.dish);
      return sections ? done({ ...draft, sections }) : stop({ kind: 'sectionGone' });
    }
    case 'editDish': {
      const at = findDish(draft, op.dishId);
      if (!at) return stop({ kind: 'dishGone' });
      const mine = changedFields(op.base, op.next);
      const theirs = changedFields(op.base, at.dish);
      const final = fieldsOf(op.next);
      const now = fieldsOf(at.dish);
      const clash = mine.filter((f) => theirs.includes(f) && now[f] !== final[f]);
      if (clash.length > 0) return stop({ kind: 'dishChanged', fields: clash, fresh: at.dish });
      const merged: SaveMenuItem = { ...at.dish };
      for (const f of mine) copyField(merged, op.next, f);
      const moving = op.toSectionId !== op.fromSectionId;
      const here = draft.sections[at.s].id;
      let sections = draft.sections.map((s, si) =>
        si === at.s ? { ...s, items: s.items.map((d, di) => (di === at.i ? merged : d)) } : s,
      );
      if (moving && here !== op.toSectionId) {
        const without = sections.map((s, si) =>
          si === at.s ? { ...s, items: s.items.filter((d) => d.id !== op.dishId) } : s,
        );
        const put = placed(without, op.toSectionId, op.newSection, merged);
        if (!put) return stop({ kind: 'sectionGone' });
        sections = withoutEmpty(put);
      }
      const next = { ...draft, sections };
      return isSame(draft, next) ? same(draft) : done(next);
    }
    case 'deleteDish': {
      const at = findDish(draft, op.dishId);
      if (!at) return same(draft);
      return done({
        ...draft,
        sections: withoutEmpty(
          draft.sections.map((s, si) =>
            si === at.s ? { ...s, items: s.items.filter((d) => d.id !== op.dishId) } : s,
          ),
        ),
      });
    }
    case 'moveDish': {
      const at = findDish(draft, op.dishId);
      if (!at) return stop({ kind: 'dishGone' });
      const items = swap(draft.sections[at.s].items, at.i, op.by);
      if (!items) return same(draft);
      return done({
        ...draft,
        sections: draft.sections.map((s, si) => (si === at.s ? { ...s, items } : s)),
      });
    }
    case 'renameSection': {
      const section = draft.sections.find((s) => s.id === op.sectionId);
      if (!section) return stop({ kind: 'sectionGone' });
      const title = op.title.trim();
      if (section.title.trim() === title) return same(draft);
      if (section.title.trim() !== op.from.trim()) {
        return stop({ kind: 'sectionRenamed', title: section.title.trim() });
      }
      return done({
        ...draft,
        sections: draft.sections.map((s) => (s.id === op.sectionId ? { ...s, title } : s)),
      });
    }
    case 'moveSection': {
      const at = draft.sections.findIndex((s) => s.id === op.sectionId);
      if (at < 0) return stop({ kind: 'sectionGone' });
      const sections = swap(draft.sections, at, op.by);
      return sections ? done({ ...draft, sections }) : same(draft);
    }
    case 'deleteSection': {
      const section = draft.sections.find((s) => s.id === op.sectionId);
      if (!section) return same(draft);
      const added = section.items.filter((d) => !op.dishIds.includes(d.id));
      if (added.length > 0) return stop({ kind: 'sectionGrew', names: added.map((d) => d.name) });
      return done({ ...draft, sections: draft.sections.filter((s) => s.id !== op.sectionId) });
    }
    case 'sectionStation': {
      const section = draft.sections.find((s) => s.id === op.sectionId);
      if (!section) return stop({ kind: 'sectionGone' });
      if (section.items.every((d) => station(d.department) === station(op.station))) {
        return same(draft);
      }
      return done({
        ...draft,
        sections: draft.sections.map((s) =>
          s.id === op.sectionId
            ? { ...s, items: s.items.map((d) => ({ ...d, department: op.station })) }
            : s,
        ),
      });
    }
    case 'saveGroup': {
      const groups = draft.extraGroups ?? [];
      if (!op.base) {
        const shape = groupShapeNoIds(op.next);
        if (groups.some((g) => groupShapeNoIds(g) === shape)) return same(draft);
        return done({ ...draft, extraGroups: [...groups, op.next] });
      }
      const baseId = op.base.id;
      const fresh = groups.find((g) => g.id === baseId);
      if (!fresh) return stop({ kind: 'groupGone' });
      const want = groupShape(op.next);
      if (groupShape(fresh) === want) return same(draft);
      if (groupShape(fresh) !== groupShape(op.base)) {
        return stop({ kind: 'groupChanged', fresh: fresh as ExtraGroup });
      }
      return done({
        ...draft,
        extraGroups: groups.map((g) => (g.id === baseId ? { ...op.next, id: baseId } : g)),
      });
    }
    case 'deleteGroup': {
      const groups = draft.extraGroups ?? [];
      if (!groups.some((g) => g.id === op.groupId)) return same(draft);
      return done({
        ...draft,
        extraGroups: groups.filter((g) => g.id !== op.groupId),
        sections: draft.sections.map((s) => ({
          ...s,
          items: s.items.map((d) =>
            d.extraGroupIds?.includes(op.groupId)
              ? { ...d, extraGroupIds: d.extraGroupIds.filter((id) => id !== op.groupId) }
              : d,
          ),
        })),
      });
    }
    case 'pricesIncludeGst':
      // A menu that never chose is billed with GST inside its prices.
      if ((draft.menuPricesIncludeGst ?? true) === op.value) return same(draft);
      return done({ ...draft, menuPricesIncludeGst: op.value });
  }
}

function isSame(a: DraftMenu, b: DraftMenu): boolean {
  return JSON.stringify(toSaveRequest(a)) === JSON.stringify(toSaveRequest(b));
}

// --- reading the menu for the screens ---

/** Where a dish is now: its section and itself. */
export function dishIn(
  menu: ShopMenu,
  dishId: string,
): { sectionId: string; dish: MenuItem } | null {
  for (const s of menu.sections ?? []) {
    const dish = (s.items ?? []).find((d) => d.id === dishId);
    if (dish) return { sectionId: s.id, dish };
  }
  return null;
}

/** The names of the dishes that carry a group. */
export function dishesUsing(menu: ShopMenu, groupId: string): string[] {
  const out: string[] = [];
  for (const s of menu.sections ?? [])
    for (const d of s.items ?? []) if (d.extraGroupIds?.includes(groupId)) out.push(d.name);
  return out;
}

/** The menu with one dish's sold-out switch changed and the server's new revision. */
export function withAvailability(
  menu: ShopMenu,
  dishId: string,
  available: boolean,
  revision: number,
): ShopMenu {
  return {
    ...menu,
    revision,
    sections: menu.sections.map((s) => ({
      ...s,
      items: s.items.map((i) => (i.id === dishId ? { ...i, available } : i)),
    })),
  };
}
