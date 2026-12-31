/**
 * The stock entry being typed, kept on the phone so closing the app (or a phone call) loses
 * nothing: one draft per shop, written a moment after the last change and removed once it is saved
 * as stock or as an estimate. A draft older than two days is dropped on start, like the web's
 * Product Entry draft. Pure apart from the injected {@link DraftStorage}.
 */
import type { StockDraft } from './stockDraft';

/** Text files by key; `expoDraftStorage` on the phone, `memoryDraftStorage` in tests. */
export interface DraftStorage {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Drafts older than this are dropped. */
export const DRAFT_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/** How long after the last change the draft is written. */
export const DRAFT_WRITE_DELAY_MS = 400;

interface Stored {
  savedAt: number;
  draft: StockDraft;
}

export interface DraftState {
  draft: StockDraft | null;
  /** True until the stored draft has been read on start. */
  restoring: boolean;
}

export interface DraftController {
  state(): DraftState;
  subscribe(listener: (state: DraftState) => void): () => void;
  restore(): Promise<void>;
  /** Replaces the draft (a new entry, an estimate opened for editing). */
  start(draft: StockDraft): void;
  update(change: (draft: StockDraft) => StockDraft): void;
  /** Forgets the draft (saved, or thrown away). */
  clear(): Promise<void>;
  /** Writes a pending change now (tests, app going to the background). */
  flush(): Promise<void>;
}

export function createDraftController(deps: {
  storage: DraftStorage;
  shopId: string;
  now?: () => number;
}): DraftController {
  const now = deps.now ?? Date.now;
  const key = `stock-draft-${deps.shopId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const listeners = new Set<(state: DraftState) => void>();
  let state: DraftState = { draft: null, restoring: true };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();

  function set(next: DraftState) {
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  function write(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const draft = state.draft;
    writing = writing
      .then(() =>
        draft
          ? deps.storage.write(key, JSON.stringify({ savedAt: now(), draft } satisfies Stored))
          : deps.storage.remove(key),
      )
      .catch((error: unknown) => console.warn('[draft] write', error));
    return writing;
  }

  function later() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void write(), DRAFT_WRITE_DELAY_MS);
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async restore() {
      try {
        const text = await deps.storage.read(key);
        if (!text) return;
        const stored = JSON.parse(text) as Stored;
        if (!stored?.draft || now() - (stored.savedAt ?? 0) > DRAFT_MAX_AGE_MS) {
          await deps.storage.remove(key);
          return;
        }
        if (state.draft === null) set({ draft: stored.draft, restoring: false });
      } catch (error) {
        console.warn('[draft] read', error);
      } finally {
        if (state.restoring) set({ ...state, restoring: false });
      }
    },
    start(draft) {
      set({ draft, restoring: false });
      later();
    },
    update(change) {
      if (!state.draft) return;
      set({ ...state, draft: change(state.draft) });
      later();
    },
    async clear() {
      set({ draft: null, restoring: false });
      await write();
    },
    flush: () => write(),
  };
}

export function memoryDraftStorage(): DraftStorage & { readonly files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    read: async (key) => files.get(key) ?? null,
    write: async (key, text) => {
      files.set(key, text);
    },
    remove: async (key) => {
      files.delete(key);
    },
  };
}
