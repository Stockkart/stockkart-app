/**
 * What the cafe Menu screen shows, worked out from the sell catalog (`GET /shops/me/sell-catalog`)
 * without touching money: which section and food-type chips exist, which tiles a filter keeps,
 * whether a tap adds at once or opens the choice sheet, and the choice sheet's rules (web
 * `CafeSellCatalogPanel.tsx`, `ExtrasDialog.tsx`). The price on a tile or on the sheet's button is
 * the menu's own number, for reading only; the bill total always comes back from the server.
 */
import type { CartLine, InventoryItem } from '../../api/contracts';
import type {
  ExtraGroup,
  ExtraOption,
  FoodType,
  MenuItem,
  SellCatalog,
} from '../../api/cafeContracts';
import { menuItemIdOf, menuRef, type MenuChoice } from './sellableRef';

/** The Stock chip: lots sold straight from stock. */
export const STOCK_SECTION = '__stock';
export const ALL = 'all';

export type Tile =
  | { kind: 'dish'; key: string; dish: MenuItem; price: number | null; hasChoices: boolean }
  | { kind: 'lot'; key: string; lot: InventoryItem; price: number | null };

export interface MenuFilter {
  section: string;
  food: FoodType | typeof ALL;
  query: string;
}

/** Sections that have dishes, in menu order, then Stock when the shop sells lots. */
export function sectionChips(catalog: SellCatalog): Array<{ id: string; title: string }> {
  const sections = catalog.menu.sections
    .filter((s) => s.items.length > 0)
    .map((s) => ({ id: s.id, title: s.title }));
  return sections;
}

/** The food types the menu uses, Veg → Egg → Non-veg; chips show only when there are two or more. */
export function foodTypes(catalog: SellCatalog): FoodType[] {
  const used = new Set<FoodType>();
  for (const s of catalog.menu.sections)
    for (const i of s.items) if (i.foodType) used.add(i.foodType);
  return (['VEG', 'EGG', 'NON_VEG'] as const).filter((f) => used.has(f));
}

/** A dish with portions or extras opens the choice sheet; a plain one is added with one tap. */
export function hasChoices(dish: MenuItem): boolean {
  return (dish.rates?.length ?? 0) > 0 || (dish.extraGroupIds?.length ?? 0) > 0;
}

/** The lowest price a dish starts at: its price, or its cheapest portion. */
export function startingPrice(dish: MenuItem): number | null {
  const prices = (dish.rates ?? []).map((r) => r.price).filter((p) => Number.isFinite(p));
  if (prices.length > 0) return Math.min(...prices);
  return dish.sellingPrice ?? null;
}

function matches(name: string | null | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || (name ?? '').toLowerCase().includes(q);
}

/** The tiles a filter keeps, in menu order. */
export function tiles(catalog: SellCatalog, filter: MenuFilter): Tile[] {
  if (filter.section === STOCK_SECTION) {
    return catalog.directStock
      .filter((lot) => matches(lot.name, filter.query))
      .map((lot) => ({
        kind: 'lot' as const,
        key: `lot:${lot.id}`,
        lot,
        price: lot.priceToRetail ?? null,
      }));
  }
  const out: Tile[] = [];
  for (const section of catalog.menu.sections) {
    if (filter.section !== ALL && section.id !== filter.section) continue;
    for (const dish of section.items) {
      if (filter.food !== ALL && dish.foodType !== filter.food) continue;
      if (!matches(dish.name, filter.query)) continue;
      out.push({
        kind: 'dish',
        key: `dish:${dish.id}`,
        dish,
        price: startingPrice(dish),
        hasChoices: dish.sellMode !== 'direct' && hasChoices(dish),
      });
    }
  }
  return out;
}

/** How many of a tile are on the bill now (every portion and choice of a dish together). */
export function countOnBill(tile: Tile, lines: readonly CartLine[]): number {
  let total = 0;
  for (const line of lines) {
    const lot =
      line.inventoryId ??
      (line.sellableRef?.startsWith('inventory:')
        ? line.sellableRef.slice('inventory:'.length)
        : null);
    if (tile.kind === 'lot' ? lot === tile.lot.id : sameDish(tile.dish, line, lot)) {
      total += line.quantity;
    }
  }
  return total;
}

function sameDish(dish: MenuItem, line: CartLine, lot: string | null): boolean {
  if (dish.sellMode === 'direct') return lot != null && lot === dish.inventoryId;
  return (line.menuItemId ?? menuItemIdOf(line.sellableRef)) === dish.id;
}

// --- the choice sheet ---

/** The extras groups of a dish, in the dish's order; an unknown group id is skipped. */
export function dishGroups(dish: MenuItem, groups: readonly ExtraGroup[] | null | undefined) {
  const byId = new Map((groups ?? []).map((g) => [g.id, g] as const));
  return (dish.extraGroupIds ?? []).flatMap((id) => byId.get(id) ?? []);
}

export function optionAvailable(option: ExtraOption): boolean {
  return option.available !== false;
}

/** Picks a group needs: at least one when required, else its `min` (the web's rule). */
export function needed(group: ExtraGroup): number {
  return group.required ? Math.max(1, group.min) : group.min;
}

/** One pick at most: the group reads as radio buttons. */
export function isSingle(group: ExtraGroup): boolean {
  return group.max <= 1;
}

export interface Choices {
  portionId: string | null;
  /** Picked option ids per group id. */
  picks: Record<string, string[]>;
}

export function emptyChoices(dish: MenuItem): Choices {
  const rates = dish.rates ?? [];
  return { portionId: rates.length === 1 ? rates[0].id : null, picks: {} };
}

/** Taps an option: a single-pick group swaps, a multi-pick group toggles up to `max`. */
export function toggle(choices: Choices, group: ExtraGroup, optionId: string): Choices {
  const current = choices.picks[group.id] ?? [];
  let next: string[];
  if (current.includes(optionId)) next = current.filter((id) => id !== optionId);
  else if (isSingle(group)) next = [optionId];
  else if (current.length >= group.max) next = current;
  else next = [...current, optionId];
  return { ...choices, picks: { ...choices.picks, [group.id]: next } };
}

/** Add is allowed once a portion is chosen (when the dish has portions) and each group has enough. */
export function canAdd(dish: MenuItem, groups: readonly ExtraGroup[], choices: Choices): boolean {
  if ((dish.rates?.length ?? 0) > 0 && !choices.portionId) return false;
  return groups.every((g) => {
    const n = (choices.picks[g.id] ?? []).length;
    return n >= needed(g) && n <= g.max;
  });
}

/** The menu's own price of the choice, for the button only. */
export function choicePrice(
  dish: MenuItem,
  groups: readonly ExtraGroup[],
  choices: Choices,
): number {
  const portion = (dish.rates ?? []).find((r) => r.id === choices.portionId);
  let price = portion?.price ?? dish.sellingPrice ?? 0;
  for (const g of groups) {
    for (const id of choices.picks[g.id] ?? []) {
      price += g.options.find((o) => o.id === id)?.price ?? 0;
    }
  }
  return price;
}

/** The bill reference of the choice. */
export function choiceRef(dish: MenuItem, choices: Choices): string {
  const picks: MenuChoice[] = [];
  for (const [groupId, ids] of Object.entries(choices.picks)) {
    for (const optionId of ids) picks.push({ groupId, optionId });
  }
  return menuRef(dish.id, choices.portionId, picks);
}
