/**
 * People (the web's Employees page): find a person by name, code or phone, with Active / Left /
 * Everyone chips (the server returns everyone when no status is sent, so Active is sent by
 * default) and a Filter sheet for the designation and "uses the Attendance app or not" (both the
 * server's filters). The list says how many people match and loads 50 more at a time. A row
 * shows where today's hours come from and opens the person; `+` adds one, and "Give a shift to
 * several people" opens the tick list (both ADD_EDIT_EMPLOYEES).
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { Employee, EmployeeStatus } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  PickerField,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import {
  filterSummary,
  NO_FILTER,
  pairedParam,
  type PairedFilter,
  type PeopleFilter,
} from './people/history';
import { hoursSourceLabel } from './people/hours';
import { LoadFailed, StaffScreen, useStaffGate } from './staffKit';

/** People asked for at a time; "Show more" asks for the next page. */
const PAGE = 50;

type Who = 'ACTIVE' | 'EXITED' | 'ALL';

export function personLine(e: Employee): string {
  return dotJoin(
    e.code,
    e.designation,
    e.status === 'EXITED' ? t('staffPeople.left') : null,
    e.status === 'ACTIVE' && e.hoursSource && e.hoursSource !== 'SHOP' ? hoursSourceLabel(e) : null,
    e.appPaired ? t('staffPeople.usesApp') : null,
  );
}

export function StaffPeopleScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const access = useStaffGate();
  const canAdd = access.status === 'ready' && access.gate.can('ADD_EDIT_EMPLOYEES');
  const [who, setWho] = useState<Who>('ACTIVE');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PeopleFilter>(NO_FILTER);
  const [draft, setDraft] = useState<PeopleFilter>(NO_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [pages, setPages] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => setPages(1), [who, query, filter]);
  const { state, refreshing, reload } = useLoad(async () => {
    const params = {
      q: query,
      status: who === 'ALL' ? null : (who as EmployeeStatus),
      designation: filter.designation,
      paired: pairedParam(filter.paired),
      size: PAGE,
    };
    const loaded = [];
    for (let page = 0; page < pages; page += 1) {
      const answer = await client.peopleList({ ...params, page });
      loaded.push(answer);
      if (page + 1 >= answer.page.totalPages) break;
    }
    return {
      items: loaded.flatMap((p) => p.items),
      total: loaded[0].page.totalItems,
      more: loaded.length < loaded[0].page.totalPages,
    };
  }, [client, shop.shopId, who, query, filter, pages]);
  useFocusReload(reload);
  const designations = useLoad(
    () => client.employeeDesignations().catch(() => []),
    [client, shop.shopId],
  );
  const people = state.data?.items ?? [];
  const narrowed = filterSummary(filter);
  const PAIRED: readonly Choice<PairedFilter>[] = [
    { value: 'ALL', label: t('staffPeople.everyone') },
    { value: 'PAIRED', label: t('staffPeople.usesApp') },
    { value: 'NOT_PAIRED', label: t('staffPeople.noApp') },
  ];
  const chips: readonly Choice<Who>[] = [
    { value: 'ACTIVE', label: t('staffPeople.active') },
    { value: 'EXITED', label: t('staffPeople.exited') },
    { value: 'ALL', label: t('staffPeople.everyone') },
  ];

  return (
    <StaffScreen
      title={t('staffPeople.title')}
      area="people"
      testID="people"
      refreshing={refreshing}
      onRefresh={reload}
      action={
        canAdd
          ? {
              icon: 'plus',
              label: t('staffPeople.add'),
              onPress: () => navigation.navigate('StaffPersonForm', undefined),
              testID: 'people-add',
            }
          : undefined
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          <SearchField
            value={text}
            onChangeText={setText}
            placeholder={t('staffPeople.search')}
            label={t('staffPeople.search')}
            clearLabel={t('common.clear')}
            testID="people-search"
          />
          <ChoiceChips
            choices={chips}
            value={who}
            onChange={setWho}
            layout="scroll"
            label={t('staffPeople.title')}
            testID="people-filter"
          />
          <PickerField
            label={t('staffPeople.filter')}
            value={narrowed}
            placeholder={t('staffPeople.filterAny')}
            onPress={() => {
              setDraft(filter);
              setFiltering(true);
            }}
            testID="people-narrow"
          />
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="people-error" />
          ) : !state.data ? (
            <SkeletonList rows={5} testID="people-loading" />
          ) : people.length === 0 ? (
            <EmptyState
              sentence={query || narrowed ? t('staffPeople.noMatch') : t('staffPeople.none')}
              action={
                canAdd && !query && !narrowed
                  ? {
                      label: t('staffPeople.add'),
                      onPress: () => navigation.navigate('StaffPersonForm', undefined),
                    }
                  : undefined
              }
              testID="people-none"
            />
          ) : (
            <>
              <AppText color="textSecondary" testID="people-count">
                {tn('staffPeople.count', state.data.total)}
              </AppText>
              <ListCard testID="people-list">
                {people.map((e, i) => (
                  <ListRow
                    key={e.id}
                    icon="person"
                    label={e.name}
                    line={personLine(e)}
                    onPress={() => navigation.navigate('StaffPerson', { id: e.id })}
                    last={i === people.length - 1}
                    testID={`people-row-${e.id}`}
                  />
                ))}
              </ListCard>
              {state.data.more ? (
                <SecondaryButton
                  label={t('staffPeople.more')}
                  onPress={() => setPages((n) => n + 1)}
                  loading={state.status === 'loading'}
                  disabled={state.status === 'loading'}
                  testID="people-more"
                />
              ) : null}
              {canAdd && who !== 'EXITED' ? (
                <ListCard>
                  <ListRow
                    icon="shift"
                    label={t('staffShiftAssign.title')}
                    line={t('staffPeople.assignLine')}
                    onPress={() => navigation.navigate('StaffShiftAssign')}
                    last
                    testID="people-assign"
                  />
                </ListCard>
              ) : null}
            </>
          )}
          <BottomSheet
            visible={filtering}
            title={t('staffPeople.filter')}
            closeLabel={t('common.cancel')}
            onClose={() => setFiltering(false)}
            testID="people-narrow-sheet"
          >
            <View style={{ gap: tokens.space.sm }}>
              <ScrollView
                style={{ maxHeight: 360 }}
                contentContainerStyle={{ gap: tokens.space.sm }}
                keyboardShouldPersistTaps="handled"
              >
                <AppText variant="heading">{t('staffPersonForm.designation')}</AppText>
                <ChoiceChips
                  choices={[
                    { value: '', label: t('staffPeople.anyDesignation') },
                    ...(designations.state.data ?? []).map((d) => ({ value: d, label: d })),
                  ]}
                  value={draft.designation ?? ''}
                  onChange={(d) => setDraft({ ...draft, designation: d || null })}
                  label={t('staffPersonForm.designation')}
                  testID="people-narrow-designation"
                />
                <AppText variant="heading">{t('staffPersonPhone.title')}</AppText>
                <ChoiceChips
                  choices={PAIRED}
                  value={draft.paired}
                  onChange={(paired) => setDraft({ ...draft, paired })}
                  label={t('staffPersonPhone.title')}
                  testID="people-narrow-paired"
                />
              </ScrollView>
              <PrimaryButton
                label={t('staffPeople.show')}
                onPress={() => {
                  setFilter(draft);
                  setFiltering(false);
                }}
                testID="people-narrow-show"
              />
            </View>
          </BottomSheet>
        </View>
      )}
    </StaffScreen>
  );
}
