/**
 * Product search: what the user asked for (text, filters, sort, sold-out batches) and the small
 * pure steps that change it. The same model as the web's
 * `core/product/src/search/searchState.ts`, so both apps send the server the same request.
 * Paging is not part of it: the phone's list loads the next page as it is scrolled. Pure.
 */
import type {
  FilterGroup,
  FilterOp,
  MatchMode,
  ProductSearchRequest,
  ProductSearchSurface,
  SearchFieldDef,
} from '../../api/searchCalls';

export interface SearchState {
  text: string;
  filters: FilterGroup[];
  match: MatchMode;
  /** `fieldKey:asc|desc`, or null for the shop's default order. */
  sort: string | null;
  /** Off (the web's default): sold-out batches are left out. */
  includeZeroStock: boolean;
}

/** One page of results; the web's default page size. */
export const PRODUCT_PAGE_SIZE = 20;

/** The server counts at most this many fields in one request (`SearchRequestValidator.MAX_FACETS`). */
export const MAX_FACETS = 6;

/** The server refuses a longer "within the next N days" (`MAX_WITHIN_DAYS`). */
export const MAX_WITHIN_DAYS = 3650;

export function emptySearchState(): SearchState {
  return { text: '', filters: [], match: 'all', sort: null, includeZeroStock: false };
}

export function findGroup(
  filters: readonly FilterGroup[],
  field: string,
  op?: FilterOp,
): FilterGroup | undefined {
  return filters.find((g) => g.field === field && (op === undefined || g.op === op));
}

/** The ticked values of a field. */
export function selectedValues(filters: readonly FilterGroup[], field: string): string[] {
  return findGroup(filters, field, 'in')?.values ?? [];
}

/** Add or remove one value from the field's `in` filter. A filter never keeps zero values. */
export function toggleValue(filters: readonly FilterGroup[], field: string, value: string) {
  const existing = findGroup(filters, field, 'in');
  if (!existing) return [...filters, { field, op: 'in' as const, values: [value] }];
  if (existing.values.includes(value)) {
    const values = existing.values.filter((v) => v !== value);
    return values.length === 0
      ? filters.filter((g) => g !== existing)
      : filters.map((g) => (g === existing ? { ...g, values } : g));
  }
  return filters.map((g) => (g === existing ? { ...g, values: [...g.values, value] } : g));
}

function withoutRange(filters: readonly FilterGroup[], field: string): FilterGroup[] {
  return filters.filter(
    (g) => !(g.field === field && (g.op === 'between' || g.op === 'withinDays')),
  );
}

/** Replace (or remove, when both ends are empty) the field's from / to filter. */
export function setRange(
  filters: readonly FilterGroup[],
  field: string,
  from: string | null,
  to: string | null,
): FilterGroup[] {
  const rest = withoutRange(filters, field);
  const f = from?.trim() || null;
  const t = to?.trim() || null;
  if (!f && !t) return rest;
  return [...rest, { field, op: 'between', values: [], from: f, to: t }];
}

/** "Within the next N days" on a date field; null or a number below 1 removes it. */
export function setWithinDays(
  filters: readonly FilterGroup[],
  field: string,
  days: number | null,
): FilterGroup[] {
  const rest = withoutRange(filters, field);
  if (days === null || !Number.isFinite(days) || days < 1) return rest;
  const whole = Math.min(MAX_WITHIN_DAYS, Math.floor(days));
  return [...rest, { field, op: 'withinDays', values: [String(whole)] }];
}

/** "Has a value" on a field. */
export function setExists(
  filters: readonly FilterGroup[],
  field: string,
  on: boolean,
): FilterGroup[] {
  const rest = filters.filter((g) => !(g.field === field && g.op === 'exists'));
  return on ? [...rest, { field, op: 'exists', values: [] }] : rest;
}

/** Every filter of one field removed. */
export function clearField(filters: readonly FilterGroup[], field: string): FilterGroup[] {
  return filters.filter((g) => g.field !== field);
}

export function sameGroup(a: FilterGroup, b: FilterGroup): boolean {
  return (
    a.field === b.field &&
    a.op === b.op &&
    (a.from ?? null) === (b.from ?? null) &&
    (a.to ?? null) === (b.to ?? null) &&
    a.values.length === b.values.length &&
    a.values.every((v, i) => v === b.values[i])
  );
}

export function removeGroup(filters: readonly FilterGroup[], group: FilterGroup): FilterGroup[] {
  return filters.filter((g) => !sameGroup(g, group));
}

/** True when the state asks for more than "everything in stock". */
export function hasCriteria(state: SearchState): boolean {
  return state.text.trim() !== '' || state.filters.length > 0;
}

/** How many filters a field holds: each ticked value counts, a range counts once. */
export function fieldFilterCount(filters: readonly FilterGroup[], field: string): number {
  return filters
    .filter((g) => g.field === field)
    .reduce((n, g) => n + (g.op === 'in' ? g.values.length : 1), 0);
}

const GROUP_ORDER: readonly string[] = ['product', 'lot', 'vertical', 'pricing', 'shop'];

/** The fields a filter can be added on, in the web's order (product, batch, vertical, pricing). */
export function filterableFields(fields: readonly SearchFieldDef[]): SearchFieldDef[] {
  const usable = fields.filter(
    (f) => f.facet || f.type === 'date' || f.type === 'number' || f.ops.includes('in'),
  );
  const rank = (f: SearchFieldDef) => {
    const i = GROUP_ORDER.indexOf(f.group);
    return i === -1 ? GROUP_ORDER.length : i;
  };
  // A stable sort keeps the catalog's order inside a group.
  return usable
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i)
    .map((x) => x.f);
}

/** The request for a state. `facets` are the fields whose counts are wanted (none on later pages). */
export function toSearchRequest(
  state: SearchState,
  surface: ProductSearchSurface,
  page: number,
  facets: readonly string[] = [],
  size: number = PRODUCT_PAGE_SIZE,
): ProductSearchRequest {
  const text = state.text.trim();
  return {
    text: text || null,
    textMode: text ? 'pattern' : null,
    filters: state.filters,
    match: state.match,
    facets: facets.slice(0, MAX_FACETS),
    sort: state.sort,
    page,
    size,
    includeZeroStock: state.includeZeroStock,
    surface,
  };
}

/** A key that changes exactly when the request's criteria change (for reload effects). */
export function criteriaKey(state: SearchState): string {
  return JSON.stringify([
    state.text.trim(),
    state.filters.map((g) => [g.field, g.op, g.values, g.from ?? null, g.to ?? null]),
    state.match,
    state.sort,
    state.includeZeroStock,
  ]);
}

/** A typed number for a Min / Max box: digits with at most three decimals, else null. */
export function numberBound(text: string): string | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(cleaned)) return null;
  return String(Number(cleaned));
}

/** A typed day count: a whole number from 1 to the server's limit, else null. */
export function daysValue(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d{1,4}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n >= 1 && n <= MAX_WITHIN_DAYS ? n : null;
}
