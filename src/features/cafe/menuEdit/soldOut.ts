/**
 * Marking a dish sold out or back on sale, and making sure the server really kept it.
 *
 * `PATCH /shops/me/menu/availability` is the one-tap switch every staff member may use; it
 * answers the menu's new revision. On inventory-api `origin/main` (Dec 2026) that call answers 200
 * and moves the revision on, but the dish's flag is NOT changed for a menu that was saved through
 * the app: the update's array filter matches `items.id`, and a saved menu stores each dish's id as
 * `_id` (found by this wave's live contract test; reported as a server bug). A phone that trusted
 * the 200 would show "Sold out" while guests keep ordering the dish.
 *
 * So after the PATCH the menu is read once more:
 * - the flag is as asked: done;
 * - it is not, and the user may save the menu (owner, admin, manager): the same change is saved as
 *   a menu operation (`editDish`, only the on-sale field, with the usual revision-clash handling);
 * - it is not, and the user may not: the caller is told, so the screen can say so instead of
 *   showing a state the server does not have.
 * When the server is fixed the second read simply agrees and nothing else happens.
 */
import type { ShopMenu } from '../../../api/cafeContracts';
import { dishIn, type MenuOp } from './menuOps';
import type { SaveOutcome } from './menuSave';

export type AvailabilityCheck =
  /** The server has the flag as asked. `menu` is its latest copy. */
  | { kind: 'kept'; menu: ShopMenu }
  /** The server does not have it, and it could not be saved another way. */
  | { kind: 'notKept'; menu: ShopMenu; outcome?: SaveOutcome }
  /** The dish is not on the menu any more. */
  | { kind: 'gone'; menu: ShopMenu };

export interface AvailabilityIo {
  load(): Promise<ShopMenu>;
  /** Saves one menu operation (`useMenuSave().run`); null = another save is in flight. */
  save: ((menu: ShopMenu, op: MenuOp) => Promise<SaveOutcome | null>) | null;
}

/** After the PATCH answered: does the server have `dishId` as `available`? If not, make it so. */
export async function confirmAvailability(
  io: AvailabilityIo,
  dishId: string,
  available: boolean,
): Promise<AvailabilityCheck> {
  const fresh = await io.load();
  const at = dishIn(fresh, dishId);
  if (!at) return { kind: 'gone', menu: fresh };
  if ((at.dish.available !== false) === available) return { kind: 'kept', menu: fresh };
  if (!io.save) return { kind: 'notKept', menu: fresh };
  const outcome = await io.save(fresh, {
    kind: 'editDish',
    dishId,
    base: at.dish,
    next: { ...at.dish, available },
    fromSectionId: at.sectionId,
    toSectionId: at.sectionId,
  });
  if (outcome?.kind === 'saved') return { kind: 'kept', menu: outcome.menu };
  return { kind: 'notKept', menu: outcome?.menu ?? fresh, outcome: outcome ?? undefined };
}
