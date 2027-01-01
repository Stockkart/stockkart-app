/**
 * Saving one change to the menu safely. The server takes the WHOLE menu with the revision it was
 * read at and refuses a stale one with 400 "Menu revision conflict — reload the menu and try again
 * (expected revision N)" (`ShopMenuService.upsertShopMenu`; a missing revision reads "Menu revision
 * missing — …"). So:
 *
 * 1. the change (`MenuOp`) is applied to the copy the screen holds and the result is sent;
 * 2. on a revision clash the menu is read again, the SAME change is applied to that fresh copy and
 *    sent once more, automatically;
 * 3. when the change no longer applies to the fresh copy (the dish is gone, someone changed the
 *    same field) nothing is sent: the caller gets `stopped` with the reason and the fresh menu,
 *    keeps the form open with the user's values and says what happened;
 * 4. a second clash in a row, or any other failure, comes back as `failed` with the server's words.
 *
 * Nothing here retries a failed network call: the user presses Save again, and because an
 * operation that is already true changes nothing, a save whose answer was lost is not sent twice.
 */
import type { ShopMenu } from '../../../api/cafeContracts';
import type { SaveShopMenuRequest } from '../../../api/cafeMenuContracts';
import { isServerRefusal } from '../../../api/transport';
import { applyOp, toSaveRequest, type MenuOp, type OpProblem } from './menuOps';

export interface MenuSaveIo {
  load(): Promise<ShopMenu>;
  save(request: SaveShopMenuRequest): Promise<ShopMenu>;
}

export type SaveOutcome =
  /** `reapplied`: the first try clashed and the change went onto a fresh copy. */
  | { kind: 'saved'; menu: ShopMenu; reapplied: boolean }
  /** Nothing was written. `menu` is the latest copy; the user's edit is still the caller's. */
  | { kind: 'stopped'; menu: ShopMenu; problem: OpProblem }
  | { kind: 'failed'; menu: ShopMenu; error: unknown };

/** The server's refusal of a save made from an old copy of the menu. */
export function isRevisionClash(error: unknown): boolean {
  return (
    isServerRefusal(error) &&
    error.status === 400 &&
    /^Menu revision (conflict|missing)/.test(error.message)
  );
}

export async function saveMenuOp(io: MenuSaveIo, menu: ShopMenu, op: MenuOp): Promise<SaveOutcome> {
  let current = menu;
  let reapplied = false;
  for (;;) {
    const applied = applyOp(current, op);
    if (!applied.ok) return { kind: 'stopped', menu: current, problem: applied.problem };
    if (!applied.changed) return { kind: 'saved', menu: current, reapplied };
    try {
      const saved = await io.save(toSaveRequest(applied.next));
      return { kind: 'saved', menu: saved, reapplied };
    } catch (error) {
      if (!isRevisionClash(error) || reapplied) return { kind: 'failed', menu: current, error };
    }
    try {
      current = await io.load();
      reapplied = true;
    } catch (error) {
      return { kind: 'failed', menu: current, error };
    }
  }
}
