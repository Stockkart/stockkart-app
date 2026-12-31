/**
 * A cafe's Sell tab, "Orders". With Dine In on (`CAFE_QR_ORDERING`, counted as on unless the server
 * enforces plans and the plan lacks it, as the web does) and at least one table, it opens on the
 * tables: two cards to a row, chips All / Needs you / To pay / Free, read again every 5 s while in
 * front. Tapping a table opens its order (a table with two guests asks which one); "Counter order"
 * opens the counter bill. A cafe without tables opens straight on the menu for a counter bill.
 *
 * Every card word comes from the board's fields (`tablesView.ts`); no money is added up here.
 */
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CafeBoardSession, CafeBoardTable, CafeTableBoard } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  EmptyState,
  Icon,
  Notice,
  OptionSheet,
  SCREEN_PADDING,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { dotJoin } from '../../lib/text';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { COUNTER, useCafeBills } from './CafeBills';
import { MenuBody } from './MenuBody';
import {
  DINE_IN_FEATURE,
  featureOn,
  filterCounts,
  isFree,
  matchesFilter,
  POLL_MS,
  sessionLines,
  type CardLine,
  type TableFilter,
} from './tablesView';
import { usePolling } from './usePolling';

type Start = { mode: 'tables'; board: CafeTableBoard } | { mode: 'menu' };

/** Tables when Dine In is on and the shop has tables; otherwise the counter menu. */
async function loadStart(client: ReturnType<typeof useServices>['client']): Promise<Start> {
  const entitlements = await client.planEntitlements().catch(() => null);
  if (!featureOn(entitlements, DINE_IN_FEATURE)) return { mode: 'menu' };
  const board = await client.tableBoard();
  return board.tables.length > 0 ? { mode: 'tables', board } : { mode: 'menu' };
}

export function CafeOrdersTab() {
  const { client } = useServices();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<RootNavigation>();
  const { state, refreshing, reload } = useLoad(() => loadStart(client), [client]);
  useFocusReload(reload);
  const start = state.data;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: tokens.color.bgCanvas,
        paddingTop: insets.top + SCREEN_PADDING,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: tokens.space.sm,
        gap: tokens.space.md,
      }}
      testID="orders"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="title" accessibilityRole="header">
          {t('tab.orders')}
        </AppText>
        {start?.mode === 'tables' ? (
          <TextButton
            link
            label={t('cafe.counterOrder')}
            onPress={() => navigation.navigate('CafeOrder', { bill: COUNTER })}
            testID="orders-counter"
          />
        ) : null}
      </View>
      {state.status === 'failed' && !start ? (
        <Notice
          tone="danger"
          title={errorText(state.error).title}
          line={errorText(state.error).line}
          action={{ label: t('common.retry'), onPress: reload }}
          testID="orders-error"
        />
      ) : !start ? (
        <SkeletonList rows={4} testID="orders-loading" />
      ) : start.mode === 'menu' ? (
        <MenuBody
          onViewOrder={() => navigation.navigate('CafeOrder', { bill: COUNTER, fromMenu: true })}
          testID="orders-menu"
        />
      ) : (
        <TablesBoard first={start.board} refreshing={refreshing} onRefresh={reload} />
      )}
    </View>
  );
}

function TablesBoard({
  first,
  refreshing,
  onRefresh,
}: {
  first: CafeTableBoard;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { client } = useServices();
  const bills = useCafeBills();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [board, setBoard] = useState(first);
  const [filter, setFilter] = useState<TableFilter>('all');
  const [picking, setPicking] = useState<CafeBoardTable | null>(null);
  const [stale, setStale] = useState<unknown>(null);
  useEffect(() => setBoard(first), [first]);

  const poll = useCallback(() => {
    client.tableBoard().then(
      (next) => {
        setBoard(next);
        setStale(null);
      },
      (error: unknown) => setStale(error),
    );
  }, [client]);
  usePolling(poll, POLL_MS);

  const counts = filterCounts(board.tables);
  const chips: Choice<TableFilter>[] = [
    { value: 'all', label: t('cafe.filterAll', { count: counts.all }) },
    { value: 'needs', label: t('cafe.filterNeeds', { count: counts.needs }) },
    { value: 'pay', label: t('cafe.filterPay', { count: counts.pay }) },
    { value: 'free', label: t('cafe.filterFree', { count: counts.free }) },
  ];
  const shown = board.tables.filter((tb) => matchesFilter(tb, filter));
  const rows: CafeBoardTable[][] = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));

  function open(table: CafeBoardTable, session: CafeBoardSession | null) {
    const key = bills.table(table.id, session?.purchaseId ?? null);
    navigation.navigate('CafeOrder', {
      bill: key,
      table: {
        tableId: table.id,
        tableName: table.name,
        groupId: session?.groupId ?? null,
        purchaseId: session?.purchaseId ?? null,
      },
    });
  }

  function tap(table: CafeBoardTable) {
    if (table.sessions.length > 1) setPicking(table);
    else open(table, table.sessions[0] ?? null);
  }

  return (
    <View style={{ flex: 1, gap: tokens.space.md }}>
      <ChoiceChips
        choices={chips}
        value={filter}
        onChange={setFilter}
        label={t('cafe.tableFilter')}
        layout="scroll"
        testID="tables-filter"
      />
      {stale ? (
        <Notice tone="warning" title={errorText(stale).title} testID="tables-stale" />
      ) : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.sm, paddingBottom: tokens.space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        testID="tables"
      >
        {shown.length === 0 ? (
          <EmptyState sentence={t('cafe.noTablesHere')} testID="tables-empty" />
        ) : (
          rows.map((row) => (
            <View key={row[0].id} style={{ flexDirection: 'row', gap: tokens.space.sm }}>
              {row.map((table) => (
                <TableCard key={table.id} table={table} onPress={() => tap(table)} />
              ))}
              {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))
        )}
      </ScrollView>
      <OptionSheet
        visible={picking != null}
        title={t('cafe.whichGuest', { table: picking?.name ?? '' })}
        options={(picking?.sessions ?? []).map((s, i) => ({
          value: s.groupId,
          label: t('cafe.guestN', { number: i + 1, name: s.customerName || t('cafe.guest') }),
          line: dotJoin(...sessionLines(s).map(cardWords)),
        }))}
        value={null}
        onPick={(groupId) => {
          const table = picking;
          setPicking(null);
          const session = table?.sessions.find((s) => s.groupId === groupId) ?? null;
          if (table) open(table, session);
        }}
        onCancel={() => setPicking(null)}
        testID="tables-guest"
      />
    </View>
  );
}

export function cardWords(line: CardLine): string {
  switch (line.kind) {
    case 'new':
      return t('cafe.cardNew', { count: line.count });
    case 'notSent':
      return t('cafe.cardNotSent', { count: line.count });
    case 'toReturn':
      return t('cafe.cardReturn', { amount: rupees(line.amount) });
    case 'toPay':
      return t('cafe.cardToPay', { amount: rupees(line.amount) });
    case 'paidSeated':
      return t('cafe.cardPaidSeated');
    case 'open':
      return t('cafe.cardOpen');
  }
}

function TableCard({ table, onPress }: { table: CafeBoardTable; onPress: () => void }) {
  const { tokens } = useTheme();
  const free = isFree(table);
  const urgent = table.sessions.some((s) => s.waitingCount > 0 || s.stalledCount > 0);
  const single = table.sessions.length === 1 ? table.sessions[0] : null;
  const words = free
    ? [t('cafe.cardFree')]
    : single
    ? sessionLines(single).map(cardWords)
    : [t('cafe.cardGuests', { count: table.sessions.length })];
  const who = single?.customerName ?? null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[table.name, who, ...words].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 112,
        padding: tokens.space.md,
        gap: tokens.space.xs,
        borderRadius: tokens.radius.card,
        borderWidth: urgent ? 2 : 1,
        borderColor: urgent ? tokens.color.warning : tokens.color.borderDefault,
        backgroundColor: free ? tokens.color.bgSurface : tokens.color.bgElevated,
        opacity: pressed ? 0.85 : 1,
      })}
      testID={`table-${table.id}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs }}>
        <Icon name="table" size={18} color={free ? 'textSecondary' : 'brand'} />
        <AppText variant="heading" style={{ flex: 1 }}>
          {table.name}
        </AppText>
      </View>
      {who ? <AppText>{who}</AppText> : null}
      {words.map((w, i) => (
        <AppText
          key={`${i}:${w}`}
          variant="secondary"
          color={urgent && i === 0 ? 'warning' : 'textSecondary'}
          testID={`table-${table.id}-line-${i}`}
        >
          {w}
        </AppText>
      ))}
    </Pressable>
  );
}
