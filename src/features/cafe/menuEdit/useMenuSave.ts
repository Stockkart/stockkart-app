/**
 * One menu save at a time for a screen: `run(menu, op)` applies the change and saves it through
 * `menuSave.saveMenuOp` (reload and re-apply on a revision clash). A press while a save is in
 * flight is dropped (null).
 */
import { useCallback, useRef, useState } from 'react';

import type { ShopMenu } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import type { MenuOp } from './menuOps';
import { saveMenuOp, type SaveOutcome } from './menuSave';

export function useMenuSave(): {
  saving: boolean;
  run(menu: ShopMenu, op: MenuOp): Promise<SaveOutcome | null>;
} {
  const { client } = useServices();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const run = useCallback(
    async (menu: ShopMenu, op: MenuOp) => {
      if (busy.current) return null;
      busy.current = true;
      setSaving(true);
      try {
        return await saveMenuOp(
          { load: () => client.menu(), save: (request) => client.saveMenu(request) },
          menu,
          op,
        );
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [client],
  );
  return { saving, run };
}
