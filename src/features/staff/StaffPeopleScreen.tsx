/**
 * People (the web's Employees page): find a person by name, code or phone, with Active / Left /
 * Everyone chips (the server returns everyone when no status is sent, so Active is sent by
 * default). A row opens the person; `+` adds one (ADD_EDIT_EMPLOYEES). Assigning shifts to many
 * people, and linking logins by hand, stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Employee, EmployeeStatus } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  SearchField,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { LoadFailed, StaffScreen, useStaffGate } from './staffKit';

type Who = 'ACTIVE' | 'EXITED' | 'ALL';

export function personLine(e: Employee): string {
  return [
    e.code,
    e.designation,
    e.status === 'EXITED' ? t('staffPeople.left') : null,
    e.appPaired ? t('staffPeople.usesApp') : null,
  ]
    .filter(Boolean)
    .join(' · ');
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
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const { state, refreshing, reload } = useLoad(
    () =>
      client.employees({
        q: query,
        status: who === 'ALL' ? null : (who as EmployeeStatus),
        size: 100,
      }),
    [client, shop.shopId, who, query],
  );
  useFocusReload(reload);
  const people = state.data?.items ?? [];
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
            label={t('staffPeople.title')}
            testID="people-filter"
          />
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="people-error" />
          ) : !state.data ? (
            <SkeletonList rows={5} testID="people-loading" />
          ) : people.length === 0 ? (
            <EmptyState
              sentence={query ? t('staffPeople.noMatch') : t('staffPeople.none')}
              action={
                canAdd && !query
                  ? {
                      label: t('staffPeople.add'),
                      onPress: () => navigation.navigate('StaffPersonForm', undefined),
                    }
                  : undefined
              }
              testID="people-none"
            />
          ) : (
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
          )}
        </View>
      )}
    </StaffScreen>
  );
}
