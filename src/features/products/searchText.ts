/**
 * Plain words for a product search: what an active filter says on its chip, what a sort is called,
 * and the line above the results. Field and value names are the server's catalog labels. Pure.
 */
import type { FilterGroup, SearchFieldDef } from '../../api/searchCalls';
import { t, tn } from '../../i18n';
import { dayText } from '../../lib/dateText';
import { count } from '../../lib/money';

/** Up to this many ticked values are spelled out on a chip; the rest are "+ N more". */
export const CHIP_VALUE_LIMIT = 2;

/** `vertical.brandName` → "Brand name" when the catalog has no label for a key. */
export function humanize(key: string): string {
  const last = key.split('.').pop() ?? key;
  const spaced = last
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function fieldLabel(key: string, fields: readonly SearchFieldDef[]): string {
  return fields.find((f) => f.key === key)?.label ?? humanize(key);
}

function bound(raw: string, type: SearchFieldDef['type'] | undefined): string {
  return type === 'date' ? dayText(raw) || raw : raw;
}

/** What one filter asks of its field: "Cipla, GSK + 2 more", "next 90 days", "5 to 20". */
export function filterDetail(group: FilterGroup, fields: readonly SearchFieldDef[]): string {
  const field = fields.find((f) => f.key === group.field);
  const display = (v: string) => field?.values.find((ev) => ev.value === v)?.label ?? v;
  switch (group.op) {
    case 'in': {
      const shown = group.values.slice(0, CHIP_VALUE_LIMIT).map(display).join(', ');
      const more = group.values.length - CHIP_VALUE_LIMIT;
      return more > 0 ? t('search.chipMore', { values: shown, count: more }) : shown;
    }
    case 'matches':
      return t('search.chipMatches', { text: group.values[0] ?? '' });
    case 'between': {
      const from = group.from ? bound(group.from, field?.type) : null;
      const to = group.to ? bound(group.to, field?.type) : null;
      if (from && to) return t('search.chipRange', { from, to });
      if (from) {
        return field?.type === 'date'
          ? t('search.chipFromDate', { from })
          : t('search.chipAtLeast', { from });
      }
      return field?.type === 'date'
        ? t('search.chipToDate', { to: to ?? '' })
        : t('search.chipAtMost', { to: to ?? '' });
    }
    case 'withinDays':
      return tn('search.chipNextDays', Number(group.values[0]) || 0);
    case 'exists':
      return t('search.chipExists');
  }
}

/** The chip's whole text: "Company: Cipla, GSK". */
export function filterChipText(group: FilterGroup, fields: readonly SearchFieldDef[]): string {
  return t('search.chip', {
    field: fieldLabel(group.field, fields),
    detail: filterDetail(group, fields),
  });
}

/** What a field's filters say together, for its row in the filter list ("Cipla, GSK; has a value"). */
export function fieldSummary(
  filters: readonly FilterGroup[],
  key: string,
  fields: readonly SearchFieldDef[],
): string | null {
  const own = filters.filter((g) => g.field === key);
  return own.length === 0 ? null : own.map((g) => filterDetail(g, fields)).join('; ');
}

function directionWords(field: SearchFieldDef, descending: boolean): string {
  if (field.type === 'date') return descending ? t('search.sortLatest') : t('search.sortSoonest');
  if (field.type === 'number') return descending ? t('search.sortHigh') : t('search.sortLow');
  return descending ? t('search.sortZa') : t('search.sortAz');
}

/** "Expiry, soonest first" for `expiryDate:asc`. */
export function describeSort(sort: string, fields: readonly SearchFieldDef[]): string {
  const [key, dir = 'asc'] = sort.split(':');
  const field = fields.find((f) => f.key === key);
  if (!field) return t('search.sortDefault');
  return t('search.sortNamed', {
    field: field.label,
    order: directionWords(field, dir === 'desc'),
  });
}

/** The value of the "shop's usual order" choice. */
export const DEFAULT_SORT = 'default';

export interface SortChoice {
  value: string;
  label: string;
  line?: string;
}

/** The sort sheet's choices: the shop's usual order, then every sortable field both ways. */
export function sortChoices(
  fields: readonly SearchFieldDef[],
  defaultSort: string | null,
): SortChoice[] {
  const out: SortChoice[] = [
    {
      value: DEFAULT_SORT,
      label: t('search.sortDefault'),
      ...(defaultSort ? { line: describeSort(defaultSort, fields) } : {}),
    },
  ];
  for (const field of fields) {
    if (!field.sortable) continue;
    out.push({ value: `${field.key}:asc`, label: describeSort(`${field.key}:asc`, fields) });
    out.push({ value: `${field.key}:desc`, label: describeSort(`${field.key}:desc`, fields) });
  }
  return out;
}

/** The line above the results: "79 batches", or "No batch matches" is the empty state's job. */
export function resultsLine(total: number): string {
  return tn('search.total', total, { count: count(total) });
}
