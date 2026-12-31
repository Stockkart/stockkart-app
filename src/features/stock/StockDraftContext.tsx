/**
 * The shop's stock draft for every stock screen (the entry, a line, the vendor picker), restored
 * from the phone when the shop opens. It also remembers the product removed last, for a moment, so
 * the entry can offer "Undo" whichever screen removed it.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useServices } from '../../app/services';
import { createDraftController, type DraftController, type DraftState } from './draftStore';
import { removeLine, restoreLine, type RemovedLine } from './stockDraft';

/** How long "Removed · Undo" stays on the entry. */
export const UNDO_MS = 6000;

interface RemovedStore {
  removed: RemovedLine | null;
  /** Takes the line off the entry and remembers it. */
  remove: (key: string) => void;
  /** Puts the remembered line back. */
  undo: () => void;
  /** Forgets the remembered line. */
  dismiss: () => void;
}

const DraftContext = createContext<DraftController | null>(null);
const RemovedContext = createContext<RemovedStore | null>(null);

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

  const [removed, setRemoved] = useState<RemovedLine | null>(null);
  useEffect(() => setRemoved(null), [controller]);
  const remove = useCallback(
    (key: string) => {
      const draft = controller.state().draft;
      if (!draft) return;
      const result = removeLine(draft, key);
      if (!result.removed) return;
      controller.update(() => result.draft);
      setRemoved(result.removed);
    },
    [controller],
  );
  const removedRef = useRef(removed);
  removedRef.current = removed;
  const undo = useCallback(() => {
    const current = removedRef.current;
    if (current) controller.update((d) => restoreLine(d, current));
    setRemoved(null);
  }, [controller]);
  const dismiss = useCallback(() => setRemoved(null), []);
  const store = useMemo(
    () => ({ removed, remove, undo, dismiss }),
    [removed, remove, undo, dismiss],
  );

  return (
    <DraftContext.Provider value={controller}>
      <RemovedContext.Provider value={store}>{children}</RemovedContext.Provider>
    </DraftContext.Provider>
  );
}

export function useStockDraft(): { drafts: DraftController; state: DraftState } {
  const drafts = useContext(DraftContext);
  if (!drafts) throw new Error('useStockDraft outside StockDraftProvider');
  const state = useSyncExternalStore(drafts.subscribe, drafts.state, drafts.state);
  return { drafts, state };
}

/** The product removed last (for "Removed · Undo") and how to remove one. */
export function useRemovedLine(): RemovedStore {
  const store = useContext(RemovedContext);
  if (!store) throw new Error('useRemovedLine outside StockDraftProvider');
  return store;
}
