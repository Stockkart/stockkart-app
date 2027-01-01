/**
 * Leave left (the web's Leave page → Balances, and the employee page's balances): per person,
 * each leave type with what is left, used and the year's quota, exactly as the server sends them
 * (`GET /hr/leave-balances`). The leave year is picked from the current one and the two before
 * it; the main button shares the server's Excel file of the year. Opened for one person from
 * their month, it shows only their row and no file.
 */
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  EmptyState,
  ListCard,
  ListRow,
  OptionSheet,
  PickerField,
  PrimaryButton,
  SearchField,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ShareProblem, useReportShare } from '../../reports/ReportParts';
import { LoadFailed, StaffScreen } from '../staffKit';
import { balanceLeft, balanceLine, balancesFileName, leaveYears } from './leaveView';

/** With more people than this the list gets a search box. */
const SEARCH_FROM = 6;

export function StaffLeaveBalancesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const route = useRoute<RouteProp<RootParams, 'StaffLeaveBalances'>>();
  const employeeId = route.params?.employeeId;
  const { tokens } = useTheme();
  /** null = the server's current leave year. */
  const [year, setYear] = useState<string | null>(null);
  /** The year the server answered with when none was asked: the current one. */
  const [currentYear, setCurrentYear] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const { share, sharing, problem } = useReportShare();

  const { state, refreshing, reload } = useLoad(
    () => client.leaveBalancesOf({ year, employeeId }),
    [client, shop.shopId, year, employeeId],
  );
  const rows = state.status === 'loading' ? null : state.data;
  useEffect(() => {
    const answered = state.status === 'ready' ? state.data[0]?.leaveYear : undefined;
    if (year === null && answered) setCurrentYear(answered);
  }, [state, year]);

  const shownYear = year ?? currentYear;
  const years = currentYear ? leaveYears(currentYear) : [];
  const text = search.trim().toLowerCase();
  const shown = (rows ?? []).filter(
    (row) => !text || `${row.name} ${row.code}`.toLowerCase().includes(text),
  );

  return (
    <StaffScreen
      title={t('staffAttBalances.title')}
      area="today"
      testID="balances"
      refreshing={refreshing}
      onRefresh={reload}
      footer={() =>
        !employeeId && shownYear && rows && rows.length > 0 ? (
          <PrimaryButton
            label={t('staffAttReg.share')}
            icon="share"
            loading={sharing}
            disabled={sharing}
            onPress={() =>
              void share(client.leaveBalancesFile(shownYear), balancesFileName(shownYear), 'xlsx')
            }
            testID="balances-share"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {shownYear ? (
            <PickerField
              label={t('staffAttBalances.year')}
              value={shownYear}
              placeholder={t('staffAttBalances.year')}
              onPress={() => setPicking(true)}
              testID="balances-year"
            />
          ) : null}
          {!employeeId && (rows?.length ?? 0) >= SEARCH_FROM ? (
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t('staffAttBalances.search')}
              label={t('staffAttBalances.search')}
              clearLabel={t('common.clear')}
              testID="balances-search"
            />
          ) : null}
          <ShareProblem problem={problem} testID="balances-share-problem" />
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="balances-error" />
          ) : !rows ? (
            <SkeletonList rows={5} testID="balances-loading" />
          ) : shown.length === 0 ? (
            <EmptyState
              sentence={rows.length === 0 ? t('staffAttBalances.none') : t('staffToday.noneHere')}
              testID="balances-none"
            />
          ) : (
            shown.map((row) => (
              <View
                key={row.employeeId}
                style={{ gap: tokens.space.xs }}
                testID={`balances-${row.employeeId}`}
              >
                <AppText variant="heading">{row.name || row.code}</AppText>
                <ListCard>
                  {row.balances.map((balance, i) => (
                    <ListRow
                      key={balance.leaveTypeId}
                      label={balance.leaveTypeName}
                      line={balanceLine(balance)}
                      amount={balanceLeft(balance)}
                      last={i === row.balances.length - 1}
                      testID={`balances-${row.employeeId}-${balance.leaveTypeId}`}
                    />
                  ))}
                </ListCard>
              </View>
            ))
          )}

          <OptionSheet
            visible={picking}
            title={t('staffAttBalances.year')}
            options={years.map((y, i) => ({
              value: y,
              label: y,
              line: i === 0 ? t('staffAttBalances.thisYear') : undefined,
            }))}
            value={shownYear}
            onPick={(value) => {
              setPicking(false);
              setYear(value === currentYear ? null : value);
            }}
            onCancel={() => setPicking(false)}
            testID="balances-year-sheet"
          />
        </View>
      )}
    </StaffScreen>
  );
}
