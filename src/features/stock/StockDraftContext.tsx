/**
 * The shop's stock draft for every stock screen (the entry, a line, the vendor picker), restored
 * from the phone when the shop opens.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useServices } from '../../app/services';
import { createDraftController, type DraftController, type DraftState } from './draftStore';

const DraftContext = createContext<DraftController | null>(null);

export function StockDraftProvider({ shopId, children }: { shopId: string; children: ReactNode }) {
  const { drafts } = useServices();
  const controller = useMemo(
    () => createDraftController({ storage: drafts, shopId }),
    [drafts, shopId],
  );
  useEffect(() => {
    void controller.restore();
    return () => void controller.flush();
  }, [controller]);
  return <DraftContext.Provider value={controller}>{children}</DraftContext.Provider>;
}

export function useStockDraft(): { drafts: DraftController; state: DraftState } {
  const drafts = useContext(DraftContext);
  if (!drafts) throw new Error('useStockDraft outside StockDraftProvider');
  const state = useSyncExternalStore(drafts.subscribe, drafts.state, drafts.state);
  return { drafts, state };
}
