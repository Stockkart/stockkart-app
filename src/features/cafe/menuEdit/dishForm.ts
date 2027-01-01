/**
 * The dish form's rules, without a screen: what the fields start as, what is wrong with them
 * (the server's own limits, said before the save: `CafeMenuVerticalValidator`,
 * `ShopMenuService.applyDishDetails`), and the dish a save sends.
 *
 * Server rules mirrored here:
 * - a dish needs a name; one price must be above 0, or every portion needs a name and a price
 *   above 0 and no two portions of a dish share a name (whatever the capitals);
 * - a portion's id is a slug frozen when the portion is first named and never changed after, as it
 *   rides in every bill line (`menu:<dish>@<portion>`). An existing portion keeps its id whatever
 *   it is renamed to; a new one gets `slugifyPortion(name)` with `-2`, `-3` on a clash, exactly as
 *   the web's Menu page makes it (`MenuAdminPage.freezePortionId`);
 * - the description is at most 300 characters;
 * - a save that sends `null` for the food mark, spicy, description, photo or extras KEEPS what is
 *   stored, so clearing sends `NONE`, `false`, `''`, `''` and `[]`;
 * - a stock lot placed on the menu has no price, portions or extras of its own.
 */
import type { FoodType, MenuItem, MenuRate, ShopMenu } from '../../../api/cafeContracts';
import type { SaveFoodType, SaveMenuItem } from '../../../api/cafeMenuContracts';
import { t } from '../../../i18n';
import { parseAmount, rupeesShort } from '../../../lib/money';
import { dotJoin, nb } from '../../../lib/text';
import { changedFields, type DishField } from './menuOps';

export const MAX_DESCRIPTION = 300;
/** The section picker's "New section…" choice. */
export const NEW_SECTION = '__new';
/** The station picker's "New station…" choice. */
export const NEW_STATION = '__new';
export const NO_TICKET = 'NONE';
const KITCHEN = 'KITCHEN';

export interface PortionDraft {
  /** The frozen id of a saved portion; '' for one added now. */
  id: string;
  name: string;
  price: string;
}

export interface DishDraft {
  name: string;
  /** A section's id, {@link NEW_SECTION}, or null before one is chosen. */
  sectionId: string | null;
  newSection: string;
  foodType: SaveFoodType;
  priceMode: 'one' | 'portions';
  price: string;
  portions: PortionDraft[];
  /** '' = the kitchen, `NONE` = no ticket, else the station's name in capitals. */
  station: string;
  extraGroupIds: string[];
  spicy: boolean;
  description: string;
  /** '' = no photo. */
  photoKey: string;
  available: boolean;
}

const priceText = (n: number | null | undefined) =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? String(n) : '';

const cleanStation = (raw: string | null | undefined) => {
  const s = (raw ?? '').trim().toUpperCase();
  return s === KITCHEN ? '' : s;
};

/** The form as it opens: a dish's own values, or an empty dish in `sectionId`. */
export function draftOf(dish: MenuItem | null, sectionId: string | null): DishDraft {
  const rates = dish?.rates ?? [];
  return {
    name: dish?.name ?? '',
    sectionId,
    newSection: '',
    foodType: dish?.foodType ?? 'NONE',
    priceMode: rates.length > 0 ? 'portions' : 'one',
    price: priceText(dish?.sellingPrice),
    portions: rates.map((r) => ({ id: r.id, name: r.name, price: priceText(r.price) })),
    station: cleanStation(dish?.department),
    extraGroupIds: [...(dish?.extraGroupIds ?? [])],
    spicy: dish?.spicy === true,
    description: dish?.description ?? '',
    photoKey: dish?.photoKey ?? '',
    available: dish ? dish.available !== false : true,
  };
}

/** One price ↔ by portion, keeping what was typed (the web's rule). */
export function withPriceMode(draft: DishDraft, mode: 'one' | 'portions'): DishDraft {
  if (mode === draft.priceMode) return draft;
  if (mode === 'portions') {
    const portions =
      draft.portions.length > 0
        ? draft.portions
        : [
            { id: '', name: '', price: draft.price },
            { id: '', name: '', price: '' },
          ];
    return { ...draft, priceMode: 'portions', portions };
  }
  return { ...draft, priceMode: 'one', price: draft.price || draft.portions[0]?.price || '' };
}

/** A portion row nothing was typed in: left out of the save and never an error. */
const blank = (p: PortionDraft) => p.name.trim() === '' && p.price.trim() === '';

export type DishProblemKey =
  | 'name'
  | 'section'
  | 'newSection'
  | 'price'
  | 'portions'
  | `portion-${number}`;

/** What must be fixed before a save, by field; empty when the dish can be sent. */
export function dishProblems(
  draft: DishDraft,
  stockItem = false,
): Partial<Record<DishProblemKey, string>> {
  const out: Partial<Record<DishProblemKey, string>> = {};
  if (draft.sectionId == null) out.section = t('menuEdit.needSection');
  else if (draft.sectionId === NEW_SECTION && draft.newSection.trim() === '') {
    out.newSection = t('menuEdit.needSectionName');
  }
  if (stockItem) return out;
  if (draft.name.trim() === '') out.name = t('menuEdit.needName');
  if (draft.priceMode === 'one') {
    if (parseAmount(draft.price) == null) out.price = t('menuEdit.needPrice');
    return out;
  }
  const seen = new Set<string>();
  let named = 0;
  draft.portions.forEach((p, i) => {
    if (blank(p)) return;
    const name = p.name.trim().toLowerCase();
    if (name === '') out[`portion-${i}`] = t('menuEdit.needPortionName');
    else if (seen.has(name)) out[`portion-${i}`] = t('menuEdit.portionTwice');
    else if (parseAmount(p.price) == null) out[`portion-${i}`] = t('menuEdit.needPrice');
    if (name !== '') {
      seen.add(name);
      named += 1;
    }
  });
  if (named === 0 && Object.keys(out).every((k) => !k.startsWith('portion-'))) {
    out.portions = t('menuEdit.needPortion');
  }
  return out;
}

/** "Half Plate" → `half-plate` (the web's `slugifyPortion`). */
export function slugifyPortion(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A new portion's id: its slug, or `portion`, with `-2`, `-3`… while a sibling has it. */
export function freezePortionId(name: string, taken: ReadonlySet<string>): string {
  const base = slugifyPortion(name) || 'portion';
  let candidate = base;
  let suffix = 2;
  while (taken.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/** The portions a save sends: saved ones keep their id, new ones get theirs now. */
export function ratesOf(portions: readonly PortionDraft[]): MenuRate[] {
  const kept = portions.filter((p) => p.name.trim() !== '');
  const taken = new Set(kept.map((p) => p.id).filter((id) => id !== ''));
  return kept.map((p) => {
    const id = p.id || freezePortionId(p.name, taken);
    taken.add(id);
    return { id, name: p.name.trim(), price: parseAmount(p.price) ?? 0 };
  });
}

/**
 * The dish a save sends. `base` (the dish as it was read) gives everything the form does not edit,
 * so fields this app does not know ride along; a new dish gets `id`.
 */
export function dishOf(draft: DishDraft, base: MenuItem | null, id: string): SaveMenuItem {
  const common = {
    ...(base ?? { id, sellMode: 'menu' as const }),
    department: draft.station,
    foodType: draft.foodType,
    available: draft.available,
  };
  if (base?.sellMode === 'direct') return { ...common, name: base.name, sellingPrice: null };
  const rates = draft.priceMode === 'portions' ? ratesOf(draft.portions) : [];
  return {
    ...common,
    name: draft.name.trim(),
    // One or the other, never both: a dish with portions has no price of its own.
    sellingPrice: rates.length > 0 ? null : parseAmount(draft.price) ?? 0,
    rates,
    spicy: draft.spicy,
    description: draft.description.trim().slice(0, MAX_DESCRIPTION),
    photoKey: draft.photoKey,
    extraGroupIds: [...draft.extraGroupIds],
  };
}

// --- stations ---

/** Stations the menu already sends tickets to, in capitals, once each (Kitchen and No ticket are fixed). */
export function stationsOf(menu: ShopMenu): string[] {
  const found = new Set<string>();
  for (const s of menu.sections ?? [])
    for (const d of s.items ?? []) {
      const station = cleanStation(d.department);
      if (station !== '' && station !== NO_TICKET) found.add(station);
    }
  return [...found].sort();
}

/** "Kitchen", "No ticket", or the station as the shop typed it. */
export function stationLabel(station: string | null | undefined): string {
  const s = cleanStation(station);
  if (s === '') return t('menuEdit.stationKitchen');
  if (s === NO_TICKET) return t('menuEdit.stationNone');
  return s;
}

// --- a dish row on the Menu screen ---

export const FOOD_LABEL: Record<FoodType, 'menuEdit.veg' | 'menuEdit.egg' | 'menuEdit.nonVeg'> = {
  VEG: 'menuEdit.veg',
  EGG: 'menuEdit.egg',
  NON_VEG: 'menuEdit.nonVeg',
};

/** "₹ 220", "Half ₹ 180 · Full ₹ 320", or "from ₹ 120" for three portions or more. */
export function dishPriceText(dish: MenuItem, lotPrice?: number | null): string {
  if (dish.sellMode === 'direct') return lotPrice != null ? rupeesShort(lotPrice) : '';
  const rates = (dish.rates ?? []).filter((r) => r.name.trim() !== '');
  if (rates.length === 0) return rupeesShort(dish.sellingPrice ?? 0);
  if (rates.length > 2) {
    return nb(
      t('menuEdit.fromPrice', { price: rupeesShort(Math.min(...rates.map((r) => r.price))) }),
    );
  }
  return dotJoin(...rates.map((r) => nb(`${r.name.trim()} ${rupeesShort(r.price)}`)));
}

/** A dish row's second line: prices, then a station other than the kitchen, then "Stock item". */
export function dishLine(dish: MenuItem, lot?: { price: number | null } | null): string {
  const direct = dish.sellMode === 'direct';
  const station = cleanStation(dish.department);
  return dotJoin(
    dishPriceText(dish, lot?.price),
    station === '' ? null : stationLabel(station),
    direct ? (lot ? t('menuEdit.stockItem') : t('menuEdit.stockItemMissing')) : null,
  );
}

/** "PB" for Paneer Butter Masala, "LA" for Lassi: what a dish without a photo shows. */
export function dishInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '·';
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return letters.toLocaleUpperCase();
}

/** "2 sections · 6 dishes · 1 sold out · prices include GST" (the web's line). */
export function menuStats(menu: ShopMenu): string {
  const dishes = (menu.sections ?? []).flatMap((s) => s.items ?? []);
  const soldOut = dishes.filter((d) => d.available === false).length;
  return dotJoin(
    nb(t('menuEdit.sectionCount', { count: (menu.sections ?? []).length })),
    nb(t('menuEdit.dishCount', { count: dishes.length })),
    soldOut > 0 ? nb(t('menuEdit.soldOutCount', { count: soldOut })) : null,
    menu.menuPricesIncludeGst === false ? t('menuEdit.pricesPlusGst') : t('menuEdit.pricesWithGst'),
  );
}

/**
 * An id for a new dish or section, in the shape the web's `crypto.randomUUID()` gives. Made on
 * the phone (not left to the server) so that a save whose answer was lost is recognised on the
 * next try: the dish is already there under this id, and nothing is added twice.
 */
export function newMenuId(random: () => number = Math.random): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** The fields a save would change: the same list `menuOps.changedFields` gives. */
const DRAFT_KEYS: Record<DishField, ReadonlyArray<keyof DishDraft>> = {
  name: ['name'],
  price: ['priceMode', 'price', 'portions'],
  station: ['station'],
  foodType: ['foodType'],
  spicy: ['spicy'],
  description: ['description'],
  photo: ['photoKey'],
  extras: ['extraGroupIds'],
  onSale: ['available'],
};

/**
 * The form after someone else changed the dish underneath: what the user changed stays as they
 * left it, everything they did not touch takes the other person's new value, so pressing Save
 * again overwrites only the fields the user really means to.
 */
export function rebasedDraft(draft: DishDraft, oldBase: MenuItem, fresh: MenuItem): DishDraft {
  const mine = new Set(changedFields(oldBase, dishOf(draft, oldBase, oldBase.id)));
  const theirs = draftOf(fresh, draft.sectionId);
  const out: Record<string, unknown> = { ...draft };
  for (const field of Object.keys(DRAFT_KEYS) as DishField[]) {
    if (mine.has(field)) continue;
    for (const key of DRAFT_KEYS[field]) out[key] = theirs[key];
  }
  return out as unknown as DishDraft;
}
