/**
 * The filters of a product search, in a bottom sheet, one step at a time. The first step lists
 * every field the shop can filter on (the server's catalog) with what is chosen so far, and the
 * switch for sold-out batches. Tapping a field opens its step:
 *
 * - a field with a fixed set of values (stock level, billing): tick them, with the server's counts;
 * - a text field (company, location, barcode…): a Find box and a tick list. Counted fields list
 *   their values with counts; typing asks the server for matching values;
 * - a date: "next 30 days" style shortcuts, or From / To from the calendar;
 * - a number: At least / At most.
 *
 * Nothing is sent while choosing: "Show results" hands the filters to the screen. The counts come
 * from the same search with only this field counted, so they honour the search text and the other
 * filters (the server leaves a field's own filter out of its counts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type {
  FacetValue,
  FilterGroup,
  ProductSearchSurface,
  SearchFieldDef,
} from '../../api/searchCalls';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  DateSheet,
  FieldRow,
  FormField,
  ListRow,
  PickerField,
  PrimaryButton,
  SearchField,
  SkeletonList,
  TextButton,
} from '../../components';
import { t, tn } from '../../i18n';
import { dayText } from '../../lib/dateText';
import { count } from '../../lib/money';
import { addDays, todayIst } from '../../lib/today';
import { useTheme } from '../../theme';
import { useDebounced } from '../sales/useDebounced';
import { CheckRow } from './FilterBar';
import {
  clearField,
  daysValue,
  filterableFields,
  findGroup,
  numberBound,
  selectedValues,
  setExists,
  setRange,
  setWithinDays,
  toSearchRequest,
  toggleValue,
  type SearchState,
} from './searchState';
import { fieldSummary } from './searchText';

export interface FilterSheetProps {
  visible: boolean;
  fields: readonly SearchFieldDef[];
  /** The search on screen: its text and filters decide the counts. */
  state: SearchState;
  /** Opens straight on this field's step (a tapped chip); null opens the list. */
  startField: string | null;
  surface: ProductSearchSurface;
  onApply: (next: Pick<SearchState, 'filters' | 'includeZeroStock'>) => void;
  onClose: () => void;
}

const FIND_DEBOUNCE_MS = 250;
const LIST_MAX_HEIGHT = 360;

export function FilterSheet({
  visible,
  fields,
  state,
  startField,
  surface,
  onApply,
  onClose,
}: FilterSheetProps) {
  const { tokens } = useTheme();
  const [step, setStep] = useState<string | null>(startField);
  const [filters, setFilters] = useState<FilterGroup[]>(state.filters);
  const [zero, setZero] = useState(state.includeZeroStock);
  /** Which end of a date range the calendar is open for. */
  const [calendar, setCalendar] = useState<'from' | 'to' | null>(null);

  // Each opening starts from what the screen shows.
  useEffect(() => {
    if (!visible) return;
    setStep(startField);
    setFilters(state.filters);
    setZero(state.includeZeroStock);
    setCalendar(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const usable = useMemo(() => filterableFields(fields), [fields]);
  const field = step ? usable.find((f) => f.key === step) ?? null : null;
  const any = filters.length > 0 || zero;
  const apply = () => onApply({ filters, includeZeroStock: zero });
  const range = field ? findGroup(filters, field.key, 'between') : undefined;

  return (
    <>
      <BottomSheet
        visible={visible && calendar === null}
        closeLabel={t('common.cancel')}
        onClose={onClose}
        title={field ? field.label : t('search.filtersTitle')}
        testID="filter-sheet"
      >
        {field ? (
          <FieldStep
            key={field.key}
            field={field}
            fields={fields}
            filters={filters}
            state={{ ...state, filters, includeZeroStock: zero }}
            surface={surface}
            onChange={setFilters}
            onCalendar={setCalendar}
          />
        ) : (
          <ScrollView
            style={{ maxHeight: LIST_MAX_HEIGHT + 80 }}
            keyboardShouldPersistTaps="handled"
          >
            <CheckRow
              label={t('search.includeSoldOut')}
              checked={zero}
              onPress={() => setZero((on) => !on)}
              testID="filter-sold-out"
            />
            {usable.map((f, i) => (
              <ListRow
                key={f.key}
                label={f.label}
                line={fieldSummary(filters, f.key, fields) ?? undefined}
                onPress={() => setStep(f.key)}
                last={i === usable.length - 1}
                testID={`filter-field-${f.key}`}
              />
            ))}
          </ScrollView>
        )}
        <View style={{ gap: tokens.space.xs, marginTop: tokens.space.md }}>
          <PrimaryButton label={t('search.showResults')} onPress={apply} testID="filter-apply" />
          {field ? (
            <TextButton
              label={t('search.moreFilters')}
              onPress={() => setStep(null)}
              testID="filter-more"
            />
          ) : any ? (
            <TextButton
              label={t('search.clearAll')}
              onPress={() => {
                setFilters([]);
                setZero(false);
              }}
              testID="filter-clear"
            />
          ) : null}
        </View>
      </BottomSheet>
      {field && calendar ? (
        <DateSheet
          visible
          title={calendar === 'from' ? t('search.dateFrom') : t('search.dateTo')}
          value={(calendar === 'from' ? range?.from : range?.to) ?? todayIst()}
          min={calendar === 'to' ? range?.from ?? undefined : undefined}
          max={calendar === 'from' ? range?.to ?? undefined : undefined}
          today={todayIst()}
          onDone={(day) => {
            setFilters((now) => {
              const current = findGroup(now, field.key, 'between');
              return setRange(
                now,
                field.key,
                calendar === 'from' ? day : current?.from ?? null,
                calendar === 'to' ? day : current?.to ?? null,
              );
            });
            setCalendar(null);
          }}
          onCancel={() => setCalendar(null)}
          onClear={() => {
            setFilters((now) => {
              const current = findGroup(now, field.key, 'between');
              return setRange(
                now,
                field.key,
                calendar === 'from' ? null : current?.from ?? null,
                calendar === 'to' ? null : current?.to ?? null,
              );
            });
            setCalendar(null);
          }}
          testID="filter-calendar"
        />
      ) : null}
    </>
  );
}

interface FieldStepProps {
  field: SearchFieldDef;
  fields: readonly SearchFieldDef[];
  filters: FilterGroup[];
  state: SearchState;
  surface: ProductSearchSurface;
  onChange: (next: FilterGroup[]) => void;
  onCalendar: (end: 'from' | 'to') => void;
}

function FieldStep(props: FieldStepProps) {
  const { field } = props;
  if (field.type === 'date') return <DateStep {...props} />;
  if (field.type === 'number') return <NumberStep {...props} />;
  return <ValuesStep {...props} />;
}

/** The server's counts for one field under the search on screen; null until they arrive or when it has none. */
function useCounts(
  field: SearchFieldDef,
  state: SearchState,
  surface: ProductSearchSurface,
): { counts: FacetValue[] | null; loading: boolean } {
  const { client } = useServices();
  const [counts, setCounts] = useState<FacetValue[] | null>(null);
  const [loading, setLoading] = useState(field.facet);
  // The step's own ticks do not change its counts, so they are read once when the step opens.
  const asked = useRef(state);
  useEffect(() => {
    if (!field.facet) return;
    let live = true;
    client.searchProducts(toSearchRequest(asked.current, surface, 0, [field.key], 1)).then(
      (answer) => {
        if (!live) return;
        setCounts(answer.facets[field.key] ?? null);
        setLoading(false);
      },
      () => {
        // Without counts the list still works (values come from the Find box).
        if (live) setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [client, field.facet, field.key, surface]);
  return { counts, loading };
}

/** Enum and text fields: a tick list, with a Find box for text. */
function ValuesStep({ field, filters, state, surface, onChange }: FieldStepProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const { counts, loading } = useCounts(field, state, surface);
  const [find, setFind] = useState('');
  const typed = useDebounced(find.trim(), FIND_DEBOUNCE_MS);
  const [found, setFound] = useState<string[] | null>(null);
  const selected = selectedValues(filters, field.key);
  const isText = field.type === 'text';
  // Typing asks the server for matching values. A text field with no counts to show (batch
  // number, or a shop with none yet) starts from the server's first values instead.
  const needValues =
    isText && (typed !== '' || !field.facet || (!loading && (counts?.length ?? 0) === 0));

  useEffect(() => {
    if (!needValues) {
      setFound(null);
      return;
    }
    let live = true;
    client.searchValues(field.key, typed).then(
      (values) => {
        if (live) setFound(values);
      },
      () => {
        if (live) setFound([]);
      },
    );
    return () => {
      live = false;
    };
  }, [client, field.key, typed, needValues]);

  const countOf = (value: string) => counts?.find((c) => c.value === value)?.count;
  const rows: Array<{ value: string; label: string; count?: number }> = [];
  const seen = new Set<string>();
  const push = (value: string, label: string, n?: number) => {
    if (seen.has(value)) return;
    seen.add(value);
    rows.push({ value, label, count: n });
  };
  if (field.type === 'enum') {
    for (const v of field.values)
      push(v.value, v.label, counts ? countOf(v.value) ?? 0 : undefined);
  } else {
    // Ticked values stay on top so they can always be unticked.
    for (const v of selected) push(v, v, countOf(v));
    if (find.trim() !== '') {
      for (const v of found ?? []) push(v, v, countOf(v));
    } else {
      for (const c of counts ?? []) push(c.value, c.label || c.value, c.count);
      for (const v of found ?? []) push(v, v, countOf(v));
    }
  }
  const waiting = loading || (isText && find.trim() !== typed) || (needValues && found === null);

  return (
    <View style={{ gap: tokens.space.sm }}>
      {isText ? (
        <SearchField
          value={find}
          onChangeText={setFind}
          placeholder={t('search.find', { field: field.label.toLowerCase() })}
          label={t('search.find', { field: field.label.toLowerCase() })}
          clearLabel={t('common.clear')}
          testID="filter-find"
        />
      ) : null}
      {selected.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
          <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
            {t('search.chosen', { count: selected.length })}
          </AppText>
          <TextButton
            label={t('common.clear')}
            onPress={() => onChange(clearField(filters, field.key))}
            style={{ width: 'auto' }}
            testID="filter-step-clear"
          />
        </View>
      ) : null}
      {rows.length === 0 && waiting ? (
        <SkeletonList rows={4} testID="filter-values-loading" />
      ) : rows.length === 0 ? (
        <AppText color="textSecondary" testID="filter-values-none">
          {find.trim() !== '' ? t('search.findNone') : t('search.valuesNone')}
        </AppText>
      ) : (
        <ScrollView style={{ maxHeight: LIST_MAX_HEIGHT }} keyboardShouldPersistTaps="handled">
          {rows.map((row, i) => (
            <CheckRow
              key={row.value}
              label={row.label}
              count={row.count === undefined ? undefined : count(row.count)}
              checked={selected.includes(row.value)}
              onPress={() => onChange(toggleValue(filters, field.key, row.value))}
              last={i === rows.length - 1}
              testID={`filter-value-${row.value}`}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** Day-count shortcuts: forward ones use the server's "within the next N days". */
const NEXT_DAYS = [30, 90] as const;
const LAST_DAYS = [30] as const;

function DateStep({ field, filters, onChange, onCalendar }: FieldStepProps) {
  const { tokens } = useTheme();
  const within = findGroup(filters, field.key, 'withinDays');
  const range = findGroup(filters, field.key, 'between');
  const exists = findGroup(filters, field.key, 'exists');
  const [days, setDays] = useState(within?.values[0] ?? '');
  // A range picked instead (calendar, "last 30 days") empties the day box.
  const hasWithin = Boolean(within);
  useEffect(() => {
    if (!hasWithin) setDays((text) => (daysValue(text) === null ? text : ''));
  }, [hasWithin]);
  const today = todayIst();
  const lastFrom = (n: number) => addDays(today, -n);
  const typedDays = daysValue(days);

  return (
    <ScrollView style={{ maxHeight: LIST_MAX_HEIGHT + 80 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: tokens.space.sm }}>
        {field.ops.includes('withinDays')
          ? NEXT_DAYS.map((n) => (
              <CheckRow
                key={`next-${n}`}
                label={tn('search.nextDays', n)}
                checked={within?.values[0] === String(n)}
                onPress={() => {
                  const on = within?.values[0] === String(n);
                  setDays(on ? '' : String(n));
                  onChange(setWithinDays(filters, field.key, on ? null : n));
                }}
                testID={`filter-next-${n}`}
              />
            ))
          : null}
        {field.ops.includes('between')
          ? LAST_DAYS.map((n) => {
              const on = range?.from === lastFrom(n) && range?.to === today;
              return (
                <CheckRow
                  key={`last-${n}`}
                  label={tn('search.lastDays', n)}
                  checked={on}
                  onPress={() => {
                    setDays('');
                    onChange(
                      on
                        ? setRange(filters, field.key, null, null)
                        : setRange(filters, field.key, lastFrom(n), today),
                    );
                  }}
                  testID={`filter-last-${n}`}
                />
              );
            })
          : null}
        {field.ops.includes('exists') ? (
          <CheckRow
            label={t('search.hasValue')}
            checked={Boolean(exists)}
            onPress={() => onChange(setExists(filters, field.key, !exists))}
            last
            testID="filter-exists"
          />
        ) : null}
        {field.ops.includes('withinDays') ? (
          <FormField
            label={t('search.withinDays')}
            value={days}
            numeric="whole"
            maxLength={4}
            onChangeText={(text) => {
              setDays(text);
              const n = daysValue(text);
              if (n !== null) onChange(setWithinDays(filters, field.key, n));
              else if (text.trim() === '' && within) {
                onChange(setWithinDays(filters, field.key, null));
              }
            }}
            error={days.trim() !== '' && typedDays === null ? t('search.daysInvalid') : undefined}
            testID="filter-days"
          />
        ) : null}
        {field.ops.includes('between') ? (
          <FieldRow shares={[1, 1]}>
            <PickerField
              label={t('search.dateFrom')}
              value={range?.from ? dayText(range.from) || range.from : ''}
              placeholder={t('search.anyDate')}
              icon="calendar"
              onPress={() => onCalendar('from')}
              testID="filter-from"
            />
            <PickerField
              label={t('search.dateTo')}
              value={range?.to ? dayText(range.to) || range.to : ''}
              placeholder={t('search.anyDate')}
              icon="calendar"
              onPress={() => onCalendar('to')}
              testID="filter-to"
            />
          </FieldRow>
        ) : null}
      </View>
    </ScrollView>
  );
}

function NumberStep({ field, filters, onChange }: FieldStepProps) {
  const { tokens } = useTheme();
  const range = findGroup(filters, field.key, 'between');
  const [from, setFrom] = useState(range?.from ?? '');
  const [to, setTo] = useState(range?.to ?? '');
  const bad = (text: string) => text.trim() !== '' && numberBound(text) === null;
  const low = numberBound(from);
  const high = numberBound(to);
  const crossed = low !== null && high !== null && Number(low) > Number(high);

  function changed(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    const a = numberBound(nextFrom);
    const b = numberBound(nextTo);
    // A half-typed or crossed range is not sent: the server would refuse the whole search.
    if (bad(nextFrom) || bad(nextTo) || (a !== null && b !== null && Number(a) > Number(b))) {
      onChange(setRange(filters, field.key, null, null));
      return;
    }
    onChange(setRange(filters, field.key, a, b));
  }

  return (
    <View style={{ gap: tokens.space.sm }}>
      <FieldRow shares={[1, 1]}>
        <FormField
          label={t('search.atLeast')}
          value={from}
          numeric="decimal"
          onChangeText={(text) => changed(text, to)}
          error={bad(from) ? t('search.numberInvalid') : undefined}
          testID="filter-min"
        />
        <FormField
          label={t('search.atMost')}
          value={to}
          numeric="decimal"
          onChangeText={(text) => changed(from, text)}
          error={
            bad(to) ? t('search.numberInvalid') : crossed ? t('search.rangeCrossed') : undefined
          }
          testID="filter-max"
        />
      </FieldRow>
    </View>
  );
}
