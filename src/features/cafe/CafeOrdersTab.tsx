/**
 * A cafe's Sell tab, "Orders": the desktop's Dine In board laid out for a phone.
 *
 * With Dine In on (`CAFE_QR_ORDERING`, counted as on unless the server enforces plans and the plan
 * lacks it, as the web does) and at least one table, it is the table board: filters All · Needs
 * you · In kitchen · To pay · Paid · Free with counts, "Phone only", the money still to collect,
 * a card per taken table (`TableCard`) and small "+ Order" tiles for the free ones. Each guest's
 * ONE main button acts from the board (KOT, accept a phone order, pay, Served, Free table), the
 * guest's name opens the Guest sheet, the captain line the picker. Board, phone orders and
 * kitchen list are read again every 5 s while in front. "Counter order" opens the counter bill.
 *
 * A cafe without tables (or without Dine In in its plan) opens straight on the menu for a counter
 * bill. Every word and state comes from the board's fields (`board/boardView.ts`).
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CafeBoardSession, CafeBoardTable, CafeTableBoard } from '../../api/cafeContracts';
import { BillScope, useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  FormField,
  Icon,
  IconButton,
  ListCard,
  ListRow,
  MIN_TOUCH,
  Notice,
  PrimaryButton,
  SCREEN_PADDING,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { takeFlash } from './board/boardFlash';
import {
  BOARD_FILTERS,
  boardTotals,
  boardView,
  isPhoneGuest,
  looseOrders,
  openBillOf,
  toCollectText,
  urgentGuest,
  waitingIds,
  waitingOrders,
  type BoardFilter,
  type MainKind,
} from './board/boardView';
import { useCafePref } from './board/devicePrefs';
import { FlashNotice, useFlash } from './board/FlashNotice';
import { GuestSheets, type GuestDialog } from './board/GuestSheets';
import { FreeTile, TableCard } from './board/TableCard';
import { useCafeBoard } from './board/useCafeBoard';
import { useGuestActions } from './board/useGuestActions';
import { COUNTER, useCafeBillController, useCafeBills } from './CafeBills';
import { MenuBody, preloadSellCatalog } from './MenuBody';
import { PaySheet, type PayTarget } from './pay/PaySheet';
import { PhoneOrderBlock } from './phone/PhoneOrderBlock';
import { useNewOrderSound } from './sound/useNewOrderSound';
import { DINE_IN_FEATURE, featureOn } from './tablesView';

type Start = { mode: 'tables'; board: CafeTableBoard } | { mode: 'menu' };

/** Tables when Dine In is on and the shop has tables; otherwise the counter menu. */
async function loadStart(client: ReturnType<typeof useServices>['client']): Promise<Start> {
  const entitlements = await client.planEntitlements().catch(() => null);
  if (!featureOn(entitlements, DINE_IN_FEATURE)) return { mode: 'menu' };
  const board = await client.tableBoard();
  return board.tables.length > 0 ? { mode: 'tables', board } : { mode: 'menu' };
}

/** Free tables to a row: small tiles that still hold "Terrace 2" at 320 px. */
const TILES_PER_ROW = 3;

export function CafeOrdersTab() {
  const { client } = useServices();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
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
      {state.status === 'failed' && !start ? (
        <>
          <Header />
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="orders-error"
          />
        </>
      ) : !start ? (
        <>
          <Header />
          <SkeletonList rows={4} testID="orders-loading" />
        </>
      ) : start.mode === 'menu' ? (
        <CounterMenu />
      ) : (
        <TablesBoard first={start.board} refreshing={refreshing} onRefresh={reload} />
      )}
    </View>
  );
}

function Header({ line, children }: { line?: string; children?: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="title" accessibilityRole="header">
          {t('tab.orders')}
        </AppText>
        {line ? (
          <AppText color="textSecondary" testID="orders-to-collect">
            {line}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A cafe without tables: the menu, on the counter bill. */
function CounterMenu() {
  const navigation = useNavigation<RootNavigation>();
  const controller = useCafeBillController(COUNTER);
  const [options, setOptions] = useState(false);
  if (!controller) return null;
  return (
    <BillScope controller={controller}>
      <Header>
        <IconButton
          icon="moreActions"
          label={t('dine.boardOptions')}
          onPress={() => setOptions(true)}
          size={24}
          testID="orders-options"
        />
      </Header>
      <MenuBody
        onViewOrder={() => navigation.navigate('CafeOrder', { bill: COUNTER, fromMenu: true })}
        testID="orders-menu"
      />
      <BoardOptions visible={options} onClose={() => setOptions(false)} onAdded={() => undefined} />
    </BillScope>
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
  const data = useCafeBoard(first);
  const { flash, say } = useFlash();
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [phoneOnly, setPhoneOnly] = useState(false);
  const [dialog, setDialog] = useState<GuestDialog | null>(null);
  const [paying, setPaying] = useState<PayTarget | null>(null);
  const [options, setOptions] = useState(false);
  const [keyShown, setKeyShown] = useCafePref('boardKey', true);

  const board = data.board ?? first;
  const tables = board.tables;
  const { orders, cooking, delivered } = data;

  // The beep for a new phone order; nothing rings for what was waiting when the board opened.
  const waiting = useMemo(
    () => (data.queueLoaded ? waitingIds(orders) : undefined),
    [data.queueLoaded, orders],
  );
  const { soundOn, setSoundOn } = useNewOrderSound(waiting);

  // The menu is read while the cashier looks at the board, so the first table opens on its dishes.
  useEffect(() => {
    preloadSellCatalog(client);
  }, [client]);

  // What another screen did (paid, sent) is told here when the board comes back to front.
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        const left = takeFlash();
        if (left) say(left);
        void data.refresh();
      }),
    // `data.refresh` keeps its identity for a client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, say, data.refresh],
  );

  const phoneOrders = [...orders, ...cooking, ...delivered];
  const waitingOf = (s: CafeBoardSession) => waitingOrders(orders, s.groupId);
  const { shown, counts } = boardView(tables, {
    filter,
    phoneOnly,
    isPhone: (s) => isPhoneGuest(s, phoneOrders),
    waitingOf,
  });
  const taken = shown.filter((tb) => tb.sessions.length > 0);
  const free = shown.filter((tb) => tb.sessions.length === 0);
  const freeRows: CafeBoardTable[][] = [];
  for (let i = 0; i < free.length; i += TILES_PER_ROW)
    freeRows.push(free.slice(i, i + TILES_PER_ROW));
  const loose = looseOrders(tables, orders);
  const chips: Choice<BoardFilter>[] = BOARD_FILTERS.map((f) => ({
    value: f.value,
    label: t(f.label, { count: counts[f.value] }),
  }));
  const empty = t(BOARD_FILTERS.find((f) => f.value === filter)?.empty ?? 'dine.emptyAll');

  /** Opens the order on the guest; a free table opens on a new order. */
  function open(table: CafeBoardTable, session: CafeBoardSession | null) {
    const bill = session ? openBillOf(session) : null;
    const key = bill
      ? bills.table(table.id, bill)
      : session
      ? bills.guest(table.id, session.groupId)
      : bills.newGuest(table.id);
    navigation.navigate('CafeOrder', {
      bill: key,
      table: {
        tableId: table.id,
        tableName: table.name,
        groupId: session?.groupId ?? null,
        purchaseId: bill,
      },
    });
  }

  const actions = useGuestActions({ orders, say, refresh: data.refresh, open });

  function payTarget(table: CafeBoardTable, session: CafeBoardSession): PayTarget | null {
    if (!session.purchaseId) return null;
    return {
      purchaseId: session.purchaseId,
      tableName: table.name,
      guest: session.customerName?.trim() || t('cafe.guest'),
    };
  }

  /** The Pay screen (split, credit, or closing a bill with nothing left to collect). */
  function openPayScreen(table: CafeBoardTable, purchaseId: string) {
    navigation.navigate('CafePay', { bill: bills.table(table.id, purchaseId) });
  }

  /** The card's Pay, as the web's `TableCard.pay`. */
  function pay(table: CafeBoardTable, session: CafeBoardSession) {
    const waitingHere = waitingOf(session);
    // A phone order without a bill is paid on the order itself; an order not yet sent would be
    // left off the bill: the Order screen says what to do with it.
    if (!session.purchaseId || waitingHere.length) return open(table, session);
    // Money due on a bill is settled on the board; the sheet reads the bill itself.
    if ((session.amountDue ?? 0) > 0) return setPaying(payTarget(table, session));
    const purchaseId = session.purchaseId;
    const go = () => openPayScreen(table, purchaseId);
    if (session.billStatus === 'PENDING') return go();
    client
      .setBillStatus({ purchaseId, status: 'PENDING', paymentMethod: 'CASH' })
      .then(go, (error: unknown) => say({ tone: 'danger', text: errorText(error).title }));
  }

  function main(table: CafeBoardTable, session: CafeBoardSession, kind: MainKind) {
    switch (kind) {
      case 'accept':
      case 'send':
        void actions.send(table, session);
        return;
      case 'checkPayment':
        open(table, session);
        return;
      case 'pay':
      case 'return':
      case 'closeBill':
        pay(table, session);
        return;
      case 'served':
        void actions.serve(table, session);
        return;
      case 'free':
        setDialog({ kind: 'free', table, session });
        return;
    }
  }

  const toCollect = toCollectText(boardTotals(tables).toCollect);
  const narrowed = filter !== 'all' || phoneOnly;

  return (
    <View style={{ flex: 1, gap: tokens.space.md }}>
      <Header line={toCollect || undefined}>
        <IconButton
          icon={soundOn ? 'bell' : 'bellOff'}
          label={soundOn ? t('dine.soundOn') : t('dine.soundOff')}
          onPress={() => setSoundOn(!soundOn)}
          size={24}
          color={soundOn ? 'brand' : 'textSecondary'}
          testID="orders-sound"
        />
        <IconButton
          icon="moreActions"
          label={t('dine.boardOptions')}
          onPress={() => setOptions(true)}
          size={24}
          testID="orders-options"
        />
      </Header>
      <ChoiceChips
        choices={chips}
        value={filter}
        onChange={setFilter}
        label={t('cafe.tableFilter')}
        layout="scroll"
        testID="tables-filter"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: phoneOnly }}
          accessibilityLabel={t('dine.phoneOnly')}
          onPress={() => setPhoneOnly(!phoneOnly)}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            flexDirection: 'row',
            alignItems: 'center',
            gap: tokens.space.xs,
            paddingHorizontal: tokens.space.md,
            borderRadius: tokens.radius.pill,
            borderWidth: 1,
            borderColor: phoneOnly ? tokens.color.brand : tokens.color.borderStrong,
            backgroundColor: phoneOnly ? tokens.color.brand : tokens.color.bgElevated,
            opacity: pressed ? 0.85 : 1,
          })}
          testID="tables-phone-only"
        >
          <Icon name="phone" size={18} color={phoneOnly ? 'textInverse' : 'textSecondary'} />
          <AppText color={phoneOnly ? 'textInverse' : 'textPrimary'}>{t('dine.phoneOnly')}</AppText>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CafeOrder', { bill: COUNTER })}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            flexShrink: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: tokens.space.xs,
            paddingHorizontal: tokens.space.md,
            borderRadius: tokens.radius.pill,
            borderWidth: 1,
            borderColor: tokens.color.borderStrong,
            backgroundColor: tokens.color.bgElevated,
            opacity: pressed ? 0.85 : 1,
          })}
          testID="orders-counter"
        >
          <Icon name="receipt" size={18} color="textSecondary" />
          <AppText style={{ flexShrink: 1 }}>{t('cafe.counterOrder')}</AppText>
        </Pressable>
      </View>
      <FlashNotice flash={flash} say={say} testID="tables-flash" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.lg }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              onRefresh();
              void data.refresh();
            }}
          />
        }
        testID="tables"
      >
        {data.stale ? (
          <Notice tone="warning" title={errorText(data.stale).title} testID="tables-stale" />
        ) : null}
        {keyShown && tables.some((tb) => tb.sessions.length) ? (
          <BoardKey onHide={() => setKeyShown(false)} />
        ) : null}
        {loose.length ? (
          <View style={{ gap: tokens.space.sm }} testID="tables-loose">
            <AppText variant="heading" accessibilityRole="header">
              {t('dine.looseOrders')}
            </AppText>
            {loose.map((order) => (
              <PhoneOrderBlock
                key={order.id}
                order={order}
                busy={actions.busy != null}
                onChanged={() => void data.refresh()}
              />
            ))}
          </View>
        ) : null}
        {!shown.length ? (
          <EmptyState
            sentence={phoneOnly ? t('dine.emptyPhoneOnly', { empty }) : empty}
            action={
              narrowed
                ? {
                    label: t('dine.showAll'),
                    onPress: () => {
                      setFilter('all');
                      setPhoneOnly(false);
                    },
                    testID: 'tables-show-all',
                  }
                : undefined
            }
            testID="tables-empty"
          />
        ) : null}
        {taken.map((table) => (
          <TableCard
            key={table.id}
            table={table}
            orders={orders}
            cooking={cooking}
            delivered={delivered}
            now={data.loadedAt}
            busy={actions.busy}
            onOpen={(session) => open(table, session ?? urgentGuest(table, waitingOf))}
            onGuest={(session) => setDialog({ kind: 'guest', table, session })}
            onCaptain={(session) => setDialog({ kind: 'captain', table, session })}
            onMain={(session, kind) => main(table, session, kind)}
            onServed={(session) => void actions.serve(table, session)}
          />
        ))}
        {free.length ? (
          <View style={{ gap: tokens.space.sm }} testID="tables-free">
            {taken.length ? (
              <AppText color="textSecondary" accessibilityRole="header">
                {t('dine.freeTables', { count: free.length })}
              </AppText>
            ) : null}
            {freeRows.map((row) => (
              <View key={row[0].id} style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                {row.map((table) => (
                  <FreeTile key={table.id} table={table} onPress={() => open(table, null)} />
                ))}
                {Array.from({ length: TILES_PER_ROW - row.length }, (_, i) => (
                  <View key={`gap-${i}`} style={{ flex: 1 }} />
                ))}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <GuestSheets
        dialog={dialog}
        setDialog={setDialog}
        data={data}
        actions={actions}
        say={say}
        onPay={pay}
        onEditCustomer={(table, session) => {
          if (session.purchaseId) {
            navigation.navigate('CafeCustomer', {
              bill: bills.table(table.id, session.purchaseId),
            });
          }
        }}
      />
      <PaySheet
        target={paying}
        onPaid={(message) => {
          say({ tone: 'success', text: message });
          void data.refresh();
        }}
        onClose={() => {
          setPaying(null);
          void data.refresh();
        }}
        onSplit={(purchaseId) => {
          const table = tables.find((tb) => tb.sessions.some((s) => s.purchaseId === purchaseId));
          setPaying(null);
          if (table) openPayScreen(table, purchaseId);
        }}
      />
      <BoardOptions
        visible={options}
        onClose={() => setOptions(false)}
        onAdded={() => {
          say({ tone: 'success', text: t('dine.tableAdded') });
          void data.refresh();
        }}
        colourKey={{ shown: keyShown, set: setKeyShown }}
      />
    </View>
  );
}

/** One note above the cards that says what the marks and colours mean; remembered when hidden. */
function BoardKey({ onHide }: { onHide: () => void }) {
  const { tokens } = useTheme();
  const item = (
    icon: 'phone' | 'bell' | 'payment',
    color: 'textSecondary' | 'danger' | 'success',
    text: string,
  ) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
      <Icon name={icon} size={16} color={color} />
      <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
  return (
    <View
      accessibilityLabel={t('dine.keyLabel')}
      style={{
        padding: tokens.space.md,
        gap: tokens.space.xs,
        borderRadius: tokens.radius.card,
        backgroundColor: tokens.color.bgSurface,
      }}
      testID="tables-key"
    >
      {item('phone', 'textSecondary', t('dine.keyPhone'))}
      {item('bell', 'danger', t('dine.keyRed'))}
      {item('payment', 'success', t('dine.keyGreen'))}
      <TextButton label={t('dine.keyHide')} onPress={onHide} testID="tables-key-hide" />
    </View>
  );
}

/** Board options: Add table, Tables & QR, the colour key. Settings, out of the way of selling. */
function BoardOptions({
  visible,
  onClose,
  onAdded,
  colourKey,
}: {
  visible: boolean;
  onClose: () => void;
  onAdded: () => void;
  colourKey?: { shown: boolean; set: (shown: boolean) => void };
}) {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  function close() {
    setAdding(false);
    setName('');
    setProblem(undefined);
    onClose();
  }

  async function save() {
    const clean = name.trim();
    if (!clean) return setProblem(t('cafe.tableNameNeeded'));
    if (saving) return;
    setSaving(true);
    try {
      await client.createCafeTable({ name: clean });
      close();
      onAdded();
    } catch (error) {
      setProblem(errorText(error).title);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('dine.close')}
      onClose={close}
      title={adding ? t('cafe.addTable') : t('dine.boardOptions')}
      testID="board-options"
    >
      {adding ? (
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('cafe.tableName')}
            value={name}
            onChangeText={(text) => {
              setName(text.slice(0, 40));
              setProblem(undefined);
            }}
            helper={t('cafe.tableNameHelper')}
            error={problem}
            autoFocus
            testID="board-add-name"
          />
          <PrimaryButton
            label={t('cafe.save')}
            onPress={() => void save()}
            loading={saving}
            testID="board-add-save"
          />
        </View>
      ) : (
        <ListCard>
          <ListRow
            icon="plus"
            label={t('cafe.addTable')}
            onPress={() => setAdding(true)}
            testID="board-add"
          />
          <ListRow
            icon="table"
            label={t('dine.tablesAndQr')}
            onPress={() => {
              close();
              navigation.navigate('CafeTables');
            }}
            last={!colourKey}
            testID="board-tables"
          />
          {colourKey ? (
            <ListRow
              icon="info"
              label={t('dine.colourKey', { state: colourKey.shown ? t('dine.on') : t('dine.off') })}
              onPress={() => colourKey.set(!colourKey.shown)}
              last
              testID="board-key"
            />
          ) : null}
        </ListCard>
      )}
    </BottomSheet>
  );
}
