import { describe, expect, it, vi } from 'vitest';

import { at, testMenu, withDish, withoutDish } from './menuFixtures';
import { applyOp, type MenuOp } from './menuOps';
import type { SaveOutcome } from './menuSave';
import { confirmAvailability } from './soldOut';

describe('confirmAvailability', () => {
  it('the server kept the switch: nothing more is sent', async () => {
    const fresh = withDish(testMenu(), 'c65', { available: false });
    const save = vi.fn();
    const check = await confirmAvailability({ load: async () => fresh, save }, 'c65', false);
    expect(check).toEqual({ kind: 'kept', menu: fresh });
    expect(save).not.toHaveBeenCalled();
  });

  it('the server did not keep it and the user may save the menu: saved as a menu change', async () => {
    // The PATCH answered 200 and moved the revision on, but the flag is as it was.
    const fresh = { ...testMenu(), revision: 8 };
    const save = vi.fn(async (menu, op: MenuOp): Promise<SaveOutcome> => {
      const applied = applyOp(menu, op);
      if (!applied.ok) throw new Error('not applied');
      return {
        kind: 'saved',
        reapplied: false,
        menu: { ...menu, revision: 9, sections: applied.next.sections as never },
      };
    });
    const check = await confirmAvailability({ load: async () => fresh, save }, 'c65', false);
    expect(check.kind).toBe('kept');
    expect(at(check.menu, 'c65').dish.available).toBe(false);
    // Only the on-sale field of that one dish is in the operation.
    const op = save.mock.calls[0][1];
    expect(op).toMatchObject({ kind: 'editDish', dishId: 'c65', fromSectionId: 's1' });
    expect(op.kind === 'editDish' && { ...op.next, available: true }).toEqual(
      at(fresh, 'c65').dish,
    );
  });

  it('the server did not keep it and the user may not save the menu: says so', async () => {
    const fresh = { ...testMenu(), revision: 8 };
    const check = await confirmAvailability({ load: async () => fresh, save: null }, 'c65', false);
    expect(check).toEqual({ kind: 'notKept', menu: fresh });
  });

  it('a save that did not go through is not reported as kept', async () => {
    const fresh = { ...testMenu(), revision: 8 };
    const failed: SaveOutcome = { kind: 'failed', menu: fresh, error: new Error('x') };
    expect(
      (
        await confirmAvailability(
          { load: async () => fresh, save: async () => failed },
          'c65',
          false,
        )
      ).kind,
    ).toBe('notKept');
    expect(
      (await confirmAvailability({ load: async () => fresh, save: async () => null }, 'c65', false))
        .kind,
    ).toBe('notKept');
  });

  it('a dish deleted in the meantime is reported as gone', async () => {
    const fresh = withoutDish(testMenu(), 'c65');
    expect(
      (await confirmAvailability({ load: async () => fresh, save: null }, 'c65', false)).kind,
    ).toBe('gone');
  });
});
