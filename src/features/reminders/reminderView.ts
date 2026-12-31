/**
 * Reminders and low stock on the phone: due text, the local date and time a reminder is set at,
 * the request bodies, and the low-stock list rules. Pure.
 *
 * Server facts this relies on (inventory-api `reminders` and `InventoryService`, Dec 2026):
 * - Every 30 s the server sends reminders that are PENDING and due, and marks them SENT. A
 *   SNOOZED or SENT reminder never fires again, so "Remind me again" sends a new time with
 *   status PENDING (not `/snooze`).
 * - Request instants are full ISO strings with a zone. The phone reads and writes them in the
 *   phone's own time zone on both sides (the web's form shifts them by the UTC offset).
 * - A null field in `PUT /reminders/{id}` is left alone, so an end date cannot be cleared; a blank
 *   note clears the note.
 * - `GET /inventory/low-stock` filters one page of all the shop's lots, so a page can hold any
 *   number of low rows and `totalItems` counts every lot. The phone reads pages until the end.
 */
import type {
  CreateReminderRequest,
  LowStockItem,
  LowStockPage,
  ReminderRow,
  ReminderStatus,
  ShopAccessWithProducts,
  UpdateReminderRequest,
} from '../../api/contracts';
import { t } from '../../i18n';
import { dayShortText, dayText, timeOfDayText } from '../../lib/dateText';

// --- local date and time ---

const pad = (n: number) => String(n).padStart(2, '0');

/** `yyyy-MM-dd` of a moment, on the phone's calendar. */
export function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `HH:mm` (24 h) of a moment, on the phone's clock. */
export function localTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The instant of a local day and time, as the ISO string the server reads. */
export function toInstant(day: string, time: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).toISOString();
}

/** `day` moved by `n` days (`yyyy-MM-dd`). */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n));
}

/** `14:30` → `2:30 pm`. */
export function timeLabel(time: string): string {
  return timeOfDayText(time);
}

/** `12 Dec` (this year) or `12 Dec 2027`. */
export function dayLabelShort(day: string, now: Date = new Date()): string {
  return Number(day.slice(0, 4)) === now.getFullYear() ? dayShortText(day) : dayText(day);
}

/** A reminder instant as `12 Dec, 2:30 pm` in the phone's time. */
export function whenText(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${dayLabelShort(localDay(date), now)}, ${timeLabel(localTime(date))}`;
}

/** Times offered in the time sheet: every half hour from 6 AM to 11:30 PM, plus `current`. */
export function timeChoices(current?: string): string[] {
  const slots: string[] = [];
  for (let h = 6; h < 24; h += 1) slots.push(`${pad(h)}:00`, `${pad(h)}:30`);
  if (current && !slots.includes(current)) slots.push(current);
  return slots.sort();
}

// --- reminder rows ---

export function isOpen(status: ReminderStatus): boolean {
  return status !== 'COMPLETED' && status !== 'CANCELLED';
}

export type ReminderFilter = 'open' | 'done' | 'all';

/**
 * The chips: To do (every reminder not done: PENDING, and SENT / SNOOZED ones that already rang),
 * Done (COMPLETED), All. Filtered over the loaded rows; the server has no status filter.
 */
export function filterReminders(
  rows: readonly ReminderRow[],
  filter: ReminderFilter,
): ReminderRow[] {
  if (filter === 'all') return rows.slice();
  if (filter === 'done') return rows.filter((r) => r.status === 'COMPLETED');
  return rows.filter((r) => isOpen(r.status));
}

/**
 * What a reminder is about, as its title: the product it watches, else the note the shopkeeper
 * wrote (its first line), else the plain word for its kind.
 */
export function reminderTitle(row: Pick<ReminderRow, 'inventory' | 'type' | 'notes'>): string {
  const name = row.inventory?.name?.trim();
  if (name) return name;
  const note = firstLine(row.notes);
  if (note) return note;
  return row.type === 'CUSTOM' ? t('reminders.custom') : t('reminders.expiry');
}

/** True when the note is already the title, so a row or a card does not print it twice. */
export function noteIsTitle(row: Pick<ReminderRow, 'inventory' | 'notes'>): boolean {
  const note = (row.notes ?? '').trim();
  return !row.inventory?.name?.trim() && note !== '' && firstLine(note) === note;
}

function firstLine(text: string | null | undefined): string {
  return (text ?? '').trim().split(/\r?\n/)[0].trim();
}

export function statusLabel(status: ReminderStatus): string {
  switch (status) {
    case 'COMPLETED':
      return t('reminders.statusDone');
    case 'CANCELLED':
      return t('reminders.statusCancelled');
    case 'SENT':
    case 'SNOOZED':
      return t('reminders.statusRang');
    default:
      return t('reminders.statusWaiting');
  }
}

export interface DueView {
  /** Calendar days from today: negative is overdue. */
  days: number;
  text: string;
  tone: 'danger' | 'warning' | 'neutral';
}

/** "Due today", "Due tomorrow", "Due in 5 days", "2 days overdue" (calendar days, phone time). */
export function reminderDue(reminderAt: string, now: Date = new Date()): DueView {
  const at = new Date(reminderAt);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const days = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) {
    const n = -days;
    return {
      days,
      text: n === 1 ? t('reminders.overdueOne') : t('reminders.overdue', { days: n }),
      tone: 'danger',
    };
  }
  if (days === 0) return { days, text: t('reminders.dueToday'), tone: 'warning' };
  if (days === 1) return { days, text: t('reminders.dueTomorrow'), tone: 'warning' };
  return {
    days,
    text: t('reminders.dueIn', { days }),
    tone: days <= 3 ? 'warning' : 'neutral',
  };
}

/** "Remind me again" in `days` days: that day, at the reminder's own time of day. */
export function remindAgainAt(reminderAt: string, days: number, now: Date = new Date()): string {
  const time = localTime(new Date(reminderAt));
  return toInstant(shiftDay(localDay(now), days), time);
}

/** Picking a day for "Remind me again": that day at the reminder's own time of day. */
export function remindOnDay(reminderAt: string, day: string): string {
  return toInstant(day, localTime(new Date(reminderAt)));
}

// --- the reminder form ---

export interface ReminderForm {
  day: string;
  time: string;
  hasEnd: boolean;
  endDay: string;
  endTime: string;
  notes: string;
}

export type ReminderFormErrors = Partial<Record<'day' | 'endDay' | 'notes', string>>;

/** A new reminder: tomorrow at 10 AM. Editing: the reminder's own day, time, end and note. */
export function reminderFormOf(row: ReminderRow | null, now: Date = new Date()): ReminderForm {
  if (!row) {
    const day = shiftDay(localDay(now), 1);
    return { day, time: '10:00', hasEnd: false, endDay: day, endTime: '18:00', notes: '' };
  }
  const at = new Date(row.reminderAt);
  const end = row.endDate ? new Date(row.endDate) : null;
  return {
    day: localDay(at),
    time: localTime(at),
    hasEnd: end !== null,
    endDay: end ? localDay(end) : localDay(at),
    endTime: end ? localTime(end) : '18:00',
    notes: row.notes ?? '',
  };
}

export const NOTES_MAX = 500;

/**
 * `needsNote`: a reminder with no product behind it is only its note, so an empty one cannot be
 * saved (it would be a row that says "Reminder" and nothing else).
 */
export function reminderFormErrors(
  form: ReminderForm,
  options: { needsNote?: boolean } = {},
): ReminderFormErrors {
  const errors: ReminderFormErrors = {};
  if (options.needsNote && form.notes.trim() === '') errors.notes = t('reminders.notesMissing');
  if (!form.day) errors.day = t('reminders.dayMissing');
  if (
    form.hasEnd &&
    form.day &&
    toInstant(form.endDay, form.endTime) < toInstant(form.day, form.time)
  ) {
    errors.endDay = t('reminders.endBeforeStart');
  }
  if (form.notes.length > NOTES_MAX) errors.notes = t('reminders.notesLong');
  return errors;
}

/** `POST /reminders`: always CUSTOM (a missing type is stored as EXPIRY). */
export function createReminderBody(form: ReminderForm): CreateReminderRequest {
  return {
    reminderAt: toInstant(form.day, form.time),
    ...(form.hasEnd ? { endDate: toInstant(form.endDay, form.endTime) } : {}),
    ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
    type: 'CUSTOM',
  };
}

/**
 * `PUT /reminders/{id}`: the new time, end and note. The status always goes with it: a done
 * reminder stays done; any other goes back to PENDING so it rings at the new time (one that
 * already rang is SENT and would never ring again).
 */
export function updateReminderBody(row: ReminderRow, form: ReminderForm): UpdateReminderRequest {
  return {
    reminderAt: toInstant(form.day, form.time),
    ...(form.hasEnd ? { endDate: toInstant(form.endDay, form.endTime) } : {}),
    notes: form.notes.trim(),
    status: row.status === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
  };
}

// --- low stock ---

export type StockLevel = 'critical' | 'low';

/** The web's rule (`inventory-alert-utils.ts`): at or below half the alert level is critical. */
export function lowStockLevel(
  item: Pick<LowStockItem, 'currentCount' | 'thresholdCount'>,
): StockLevel {
  const current = item.currentCount ?? 0;
  return current <= item.thresholdCount / 2 ? 'critical' : 'low';
}

/**
 * The rows the phone prints in red: nothing left, or a quarter of the alert level or less. Half
 * the level (the web's "critical") is most of the list in a shop that never set its own levels,
 * so on a small screen it would mark everything and say nothing.
 */
export function stockUrgent(item: Pick<LowStockItem, 'currentCount' | 'thresholdCount'>): boolean {
  const current = item.currentCount ?? 0;
  return current <= 0 || current <= item.thresholdCount / 4;
}

/** Critical rows first, each group in the server's order. */
export function sortLowStock(rows: readonly LowStockItem[]): LowStockItem[] {
  const critical = rows.filter((r) => lowStockLevel(r) === 'critical');
  const low = rows.filter((r) => lowStockLevel(r) !== 'critical');
  return [...critical, ...low];
}

/**
 * Whether this user may change an alert level: the owner always; anyone else needs product edit,
 * and under PERMISSION_BASED editing the `thresholdCount` field (`RbacService`).
 */
export function canSetThreshold(access: ShopAccessWithProducts | null | undefined): boolean {
  if (!access) return false;
  if (access.owner) return true;
  const products = access.productSearch;
  if (!products?.canEdit) return false;
  if (products.editMode !== 'PERMISSION_BASED') return true;
  return (products.editableFields ?? []).includes('thresholdCount');
}

/** A typed alert level: a whole number from 1 (the web's minimum; the server takes any). */
export function thresholdValue(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d{1,7}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n >= 1 ? n : null;
}

/**
 * After a new alert level is saved: the row takes it, or leaves the list when the stock is now
 * above it (the server compares base units: `currentBaseCount`).
 */
export function afterThresholdSet(
  rows: readonly LowStockItem[],
  id: string,
  threshold: number,
): LowStockItem[] {
  return rows.flatMap((row) => {
    if (row.id !== id) return [row];
    const base = row.currentBaseCount ?? row.currentCount ?? 0;
    return base > threshold ? [] : [{ ...row, thresholdCount: threshold }];
  });
}

export interface LowStockScan {
  rows: LowStockItem[];
  /** Lots looked at so far. */
  checked: number;
  /** Every lot of the shop. */
  total: number;
  done: boolean;
  /** Stopped at the page cap with lots still unchecked. */
  capped: boolean;
}

export const LOW_STOCK_PAGE_SIZE = 50;
export const LOW_STOCK_MAX_PAGES = 10;

/**
 * Reads the low-stock pages one after another until the server's last page (or the cap), handing
 * each step to `onStep` so the screen shows what was found so far. `stopped()` ends it early (the
 * screen went away or a refresh started over).
 */
export async function scanLowStock(
  load: (page: number, size: number) => Promise<LowStockPage>,
  onStep: (scan: LowStockScan) => void,
  stopped: () => boolean,
  size: number = LOW_STOCK_PAGE_SIZE,
  maxPages: number = LOW_STOCK_MAX_PAGES,
): Promise<LowStockScan> {
  let rows: LowStockItem[] = [];
  let scan: LowStockScan = { rows, checked: 0, total: 0, done: false, capped: false };
  for (let page = 0; page < maxPages; page += 1) {
    const answer = await load(page, size);
    if (stopped()) return scan;
    const seen = new Set(rows.map((r) => r.id));
    rows = [...rows, ...(answer.data ?? []).filter((r) => !seen.has(r.id))];
    const total = Number(answer.page?.totalItems) || 0;
    const pages = Number(answer.page?.totalPages) || 0;
    const last = page + 1 >= pages;
    scan = {
      rows,
      checked: Math.min(total, (page + 1) * size),
      total,
      done: last,
      capped: !last && page + 1 >= maxPages,
    };
    onStep(scan);
    if (last) break;
  }
  if (!scan.done && !scan.capped) scan = { ...scan, capped: true };
  return scan;
}
