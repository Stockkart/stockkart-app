/**
 * Home's shortcuts as the user chose them, kept on the phone per shop: a list of menu entry ids
 * (`featureMap.PHONE_ENTRIES`) in the order they are shown. Nothing saved means the shop's usual
 * set. Pure apart from the injected {@link ShortcutStorage}; on the phone that is the app's
 * text-file store (`expoDraftStorage`, through `Services.drafts`), in tests a memory one.
 */

/** Text by key: the same shape as the stock draft's storage, so one Expo adapter serves both. */
export interface ShortcutStorage {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

interface Stored {
  ids: string[];
}

function keyOf(shopId: string): string {
  return `home-shortcuts-${shopId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

/** The saved ids, or null when the user has not chosen (or the file cannot be read). */
export async function readShortcuts(
  storage: ShortcutStorage,
  shopId: string,
): Promise<string[] | null> {
  try {
    const text = await storage.read(keyOf(shopId));
    if (!text) return null;
    const stored = JSON.parse(text) as Partial<Stored> | null;
    if (!stored || !Array.isArray(stored.ids)) return null;
    return stored.ids.filter((id): id is string => typeof id === 'string');
  } catch {
    return null;
  }
}

export async function writeShortcuts(
  storage: ShortcutStorage,
  shopId: string,
  ids: readonly string[],
): Promise<void> {
  await storage.write(keyOf(shopId), JSON.stringify({ ids: [...ids] } satisfies Stored));
}

/** Back to the shop's usual set. */
export async function clearShortcuts(storage: ShortcutStorage, shopId: string): Promise<void> {
  await storage.remove(keyOf(shopId));
}

/**
 * The shortcuts to draw: the saved ids (the usual set when nothing is saved) that the user can
 * open now, without repeats, at most `max`. A page the user lost access to is left out, not
 * forgotten: it comes back when the access does.
 */
export function shownShortcuts(
  saved: readonly string[] | null,
  usual: readonly string[],
  canOpen: (id: string) => boolean,
  max: number,
): string[] {
  const out: string[] = [];
  for (const id of saved ?? usual) {
    if (out.length >= max) break;
    if (canOpen(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * A tap in the chooser: takes `id` off when it is chosen, adds it at the end otherwise. `full` is
 * true when it could not be added because `max` are chosen already.
 */
export function toggleShortcut(
  ids: readonly string[],
  id: string,
  max: number,
): { ids: string[]; full: boolean } {
  if (ids.includes(id)) return { ids: ids.filter((have) => have !== id), full: false };
  if (ids.length >= max) return { ids: [...ids], full: true };
  return { ids: [...ids, id], full: false };
}
