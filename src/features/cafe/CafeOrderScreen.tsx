/**
 * One order: a table's guest, or the counter bill. The desktop's order panel (`OrderPanel.tsx` over
 * Sell) and its Counter page, as one phone screen.
 *
 * A table (`TableOrder`): a tab per guest and "+ New guest" (shops that take several customers a
 * table), the table / guest / token row, the captain line, the Food line with Served, the guest's
 * phone orders, then the bill: dishes with their kitchen state, − / +, a kitchen note per line,
 * and ONE main button (`orderView.mainAction`): KOT → Pay ₹… (the pay sheet) → Close bill. After a
 * round is sent or the bill is paid the screen goes back to the board, which says what was done.
 * When the guest leaves the table (moved, merged, freed, paid and served) the screen follows
 * them, else shows the table's first guest, else goes back.
 *
 * The counter (`CounterOrder`): the same bill part, with "Eat here | Take away" (remembered) and
 * "Print KOT · 1 new", the paid bills still waiting for food, the token number, and "Pay" on the
 * same pay sheet; after paying a new bill starts for the next customer. The cashier can hold
 * several open bills ("Open bills", "New bill").
 *
 * KOT first waits for every bill change to reach the server, then presses with a parked
 * idempotency key (`punchKeys.ts`), so a lost answer never cooks twice.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import type { CartLine } from '../../api/contracts';
import type {
  CafeBoardSession,
  CafeBoardTable,
  CafeOpenBill,
  CafeOrderType,
} from '../../api/cafeContracts';
import { BillScope, useBill, useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  Chip,
  type Choice,
  ChoiceChips,
  ConfirmSheet,
  Icon,
  ListCard,
  ListRow,
  MIN_TOUCH,
  moreAction,
  Notice,
  PrimaryButton,
  QuantityStepper,
  Screen,
  SecondaryButton,
  SkeletonList,
  SummaryBar,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees, rupeesShort } from '../../lib/money';
import { dotJoin, NBSP } from '../../lib/text';
import type { CafeTableRef, RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { leaveFlash, type Flash } from './board/boardFlash';
import {
  guestName,
  guestStatus,
  guestTabWord,
  hasPaidBill,
  isPhoneGuest,
  lockOf,
  openBillOf,
  panelGuest,
  phoneOrdersOf,
  waitingOrders,
} from './board/boardView';
import { captainLineText } from './board/captains';
import { useCafePref } from './board/devicePrefs';
import { FlashNotice, useFlash } from './board/FlashNotice';
import { GuestSheets, type GuestDialog } from './board/GuestSheets';
import { useCafeBoard, type CafeBoardData } from './board/useCafeBoard';
import { useGuestActions } from './board/useGuestActions';
import { COUNTER, useCafeBillController, useCafeBills } from './CafeBills';
import { CounterWaitingStrip } from './counter/CounterWaitingStrip';
import { KitchenTicketsSheet } from './kitchen/KitchenTicketsSheet';
import { LineNoteSheet } from './kitchen/LineNoteSheet';
import {
  billOpen,
  canNote,
  cancellationOnly,
  lineKitchen,
  mainAction,
  unsentLineCount,
  type MainAction,
} from './orderView';
import { PaySheet, type PayTarget } from './pay/PaySheet';
import { PhoneOrderBlock } from './phone/PhoneOrderBlock';
import { sendToKitchen } from './punchKeys';

export function CafeOrderScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafeOrder'>>();
  const params = route.params;
  if (params?.table) return <TableOrder first={params.table} firstKey={params.bill} />;
  return <CounterOrder fromMenu={params?.fromMenu === true} />;
}

// ------------------------------------------------------------------ a table's guest

/** The "+ New guest" tab's value among the guests' ids. */
const NEW_GUEST = '+new';

interface At {
  tableId: string;
  /** The guest the screen is on; null for a new guest (or the one guest of a one-customer table). */
  groupId: string | null;
  /** The bill controller used while the guest has no open bill on the board. */
  key: string;
}

function TableOrder({ first, firstKey }: { first: CafeTableRef; firstKey: string }) {
  const navigation = useNavigation<RootNavigation>();
  const bills = useCafeBills();
  const data = useCafeBoard();
  const { flash, say } = useFlash();
  const [at, setAt] = useState<At>({
    tableId: first.tableId,
    groupId: first.groupId,
    key: firstKey,
  });
  const [dialog, setDialog] = useState<GuestDialog | null>(null);
  /** Pay from the Guest sheet (money due while the main button sends to the kitchen). */
  const [paying, setPaying] = useState<PayTarget | null>(null);
  const paidText = useRef<string | null>(null);

  const board = data.board;
  const multiple = board?.multipleCustomers ?? true;
  const table = board?.tables.find((tb) => tb.id === at.tableId) ?? null;
  const session = table
    ? panelGuest(table, { purchaseId: null, groupId: at.groupId }, multiple)
    : null;
  const openBill = session ? openBillOf(session) : null;
  // A guest's open bill names its controller; one that already holds this bill is reused.
  const key = openBill ? bills.table(at.tableId, openBill) : at.key;
  const controller = useCafeBillController(key);
  const billId = controller?.state().bill?.purchaseId ?? null;

  const leave = useCallback(() => navigation.goBack(), [navigation]);
  const go = useCallback(
    (tb: CafeBoardTable, guest: CafeBoardSession | null) => {
      const bill = guest ? openBillOf(guest) : null;
      setAt({
        tableId: tb.id,
        groupId: guest?.groupId ?? null,
        key: bill
          ? bills.table(tb.id, bill)
          : guest
          ? bills.guest(tb.id, guest.groupId)
          : bills.newGuest(tb.id),
      });
    },
    [bills],
  );

  // A table the board does not have (deleted, switched off and empty).
  const unknown = board != null && !table;
  useEffect(() => {
    if (!unknown) return;
    leaveFlash({ tone: 'warning', text: t('dine.tableGone') });
    leave();
  }, [unknown, leave]);

  // A new guest's first dish opened their bill: the screen is on that guest from now on.
  useEffect(() => {
    if (at.groupId || !table || !billId) return;
    const mine = table.sessions.find((s) => s.purchaseId === billId);
    if (mine) setAt((old) => ({ ...old, groupId: mine.groupId }));
  }, [at.groupId, table, billId]);

  // The guest left this table (moved, merged, freed, paid and served): follow them, else the
  // table's first guest, else back to the board.
  const lastGuest = useRef<string | null>(null);
  const sessionId = session?.groupId ?? null;
  useEffect(() => {
    if (sessionId) {
      lastGuest.current = sessionId;
      return;
    }
    const gone = lastGuest.current;
    if (!gone || !table || !board) return;
    lastGuest.current = null;
    // Picked "+ New guest": the guest is still here.
    if (table.sessions.some((s) => s.groupId === gone)) return;
    const moved = board.tables.find((tb) => tb.sessions.some((s) => s.groupId === gone));
    const there = moved?.sessions.find((s) => s.groupId === gone);
    if (moved && there) go(moved, there);
    else if (table.sessions[0]) go(table, table.sessions[0]);
    else leave();
  }, [sessionId, table, board, go, leave]);

  const open = useCallback((tb: CafeBoardTable, guest: CafeBoardSession) => go(tb, guest), [go]);
  const actions = useGuestActions({ orders: data.orders, say, refresh: data.refresh, open });

  if (!controller || !table) {
    return (
      <Screen title={t('cafe.orderTitle')} onBack={leave} backTestID="order-back" testID="order">
        {controller ? (
          <SkeletonList rows={4} testID="order-opening" />
        ) : (
          <Notice tone="info" title={t('cafe.orderGone')} testID="order-gone" />
        )}
      </Screen>
    );
  }

  const waiting = session ? waitingOrders(data.orders, session.groupId) : [];
  const locked = lockOf(session, multiple, waiting.length);
  const status = session ? guestStatus(session, waiting) : null;
  const others = table.sessions.filter((s) => s.groupId !== session?.groupId);
  const phoneOrders = session ? phoneOrdersOf(session, data) : [];
  const paidBill = hasPaidBill(session);
  const name = session ? guestName(session) : '';

  const tabs =
    table.sessions.length > 1 || (multiple && table.active && table.sessions.length > 0) ? (
      <GuestTabs
        table={table}
        current={session}
        multiple={multiple}
        data={data}
        onPick={(guest) => go(table, guest)}
        onNew={() => go(table, null)}
      />
    ) : null;

  const top = (
    <>
      {session ? (
        <GuestHead
          table={table}
          session={session}
          busy={actions.busy != null}
          onCaptain={() => setDialog({ kind: 'captain', table, session })}
          onGuest={() => setDialog({ kind: 'guest', table, session })}
          onServed={() => void actions.serve(table, session)}
        />
      ) : null}
      {session && phoneOrders.length ? (
        <View
          style={{ gap: 8 }}
          accessibilityLabel={t('dine.phoneOrdersOf', { name })}
          testID="order-phone-orders"
        >
          {phoneOrders.map((order) => (
            <PhoneOrderBlock
              key={order.id}
              order={order}
              busy={actions.busy != null}
              onSharedBill={Boolean(order.purchaseId) && order.purchaseId === session.purchaseId}
              others={others.map((s, index) => ({
                groupId: s.groupId,
                label: t('cafe.guestN', {
                  number: table.sessions.indexOf(s) + 1 || index + 1,
                  name: s.customerName?.trim() || t('cafe.guest'),
                }),
              }))}
              onChanged={() => {
                void data.refresh();
                void controller.reload().catch(() => undefined);
              }}
            />
          ))}
        </View>
      ) : null}
    </>
  );

  // The guest's own lines of the More menu: what the table's panel and cards offer.
  const more: MoreRow[] =
    session && status
      ? [
          ...(!paidBill && table.active
            ? [
                {
                  id: 'move',
                  icon: 'chevron' as const,
                  label: t('dine.moveTable'),
                  run: () => setDialog({ kind: 'move', table, session }),
                },
              ]
            : []),
          ...(others.length && !paidBill
            ? [
                {
                  id: 'merge',
                  icon: 'team' as const,
                  label: t('dine.merge'),
                  run: () => setDialog({ kind: 'merge', table, session }),
                },
              ]
            : []),
          ...(status.undoServed
            ? [
                {
                  id: 'unserved',
                  icon: 'returns' as const,
                  label: t('dine.notServedYet'),
                  run: () => void actions.serve(table, session, true),
                },
              ]
            : []),
          ...(status.freeInMenu || status.main?.kind === 'free'
            ? [
                {
                  id: 'free',
                  icon: 'table' as const,
                  label: t('cafe.freeTable'),
                  run: () => setDialog({ kind: 'free', table, session }),
                },
              ]
            : waiting.length
            ? [
                {
                  id: 'close-session',
                  icon: 'close' as const,
                  label: t('dine.closeSession'),
                  run: () => setDialog({ kind: 'close', table, session }),
                },
              ]
            : []),
        ]
      : [];

  return (
    <BillScope controller={controller}>
      <OrderView
        key={key}
        billKey={key}
        screenTitle={t('cafe.orderTitle')}
        payName={table.name}
        payGuest={session ? session.customerName?.trim() || t('cafe.guest') : null}
        counter={false}
        locked={locked}
        tabs={tabs}
        top={top}
        heading={session ? null : <NewGuestHead table={table} />}
        more={more}
        newBill={
          multiple && table.active && session
            ? { label: t('dine.newGuest'), run: () => go(table, null) }
            : null
        }
        guestMain={
          session && status?.main?.kind === 'free'
            ? { label: t('cafe.freeTable'), run: () => setDialog({ kind: 'free', table, session }) }
            : session && status?.main?.kind === 'served'
            ? { label: t('cafe.served'), run: () => void actions.serve(table, session) }
            : null
        }
        flash={flash}
        say={say}
        onLeave={leave}
        onDone={(done) => {
          leaveFlash(done);
          leave();
        }}
        refresh={() => void data.refresh()}
        menuTitle={t('cafe.addTo', { table: table.name })}
        fromMenu={false}
      />
      <GuestSheets
        dialog={dialog}
        setDialog={setDialog}
        data={data}
        actions={actions}
        say={say}
        onPay={(tb, guest) => {
          if (!guest.purchaseId) return;
          // The sheet reads the bill itself; every change on screen is saved first.
          void controller.settled().then(() =>
            setPaying({
              purchaseId: guest.purchaseId as string,
              tableName: tb.name,
              guest: guest.customerName?.trim() || t('cafe.guest'),
            }),
          );
        }}
        onEditCustomer={(tb, guest) => {
          if (guest.purchaseId) {
            navigation.navigate('CafeCustomer', { bill: bills.table(tb.id, guest.purchaseId) });
          }
        }}
      />
      <PaySheet
        target={paying}
        onPaid={(message) => {
          paidText.current = message;
        }}
        onClose={(paid) => {
          setPaying(null);
          if (paid) {
            leaveFlash({ tone: 'success', text: paidText.current ?? '' });
            leave();
          } else {
            void controller.reload().catch(() => undefined);
          }
        }}
        onSplit={() => {
          setPaying(null);
          navigation.navigate('CafePay', { bill: key });
        }}
      />
    </BillScope>
  );
}

function GuestTabs({
  table,
  current,
  multiple,
  data,
  onPick,
  onNew,
}: {
  table: CafeBoardTable;
  current: CafeBoardSession | null;
  multiple: boolean;
  data: CafeBoardData;
  onPick: (session: CafeBoardSession) => void;
  onNew: () => void;
}) {
  const orders = [...data.orders, ...data.cooking, ...data.delivered];
  const several = table.sessions.length > 1;
  const choices: Choice<string>[] = [
    ...(several
      ? table.sessions.map((s, index) => ({
          value: s.groupId,
          label: dotJoin(
            t('dine.guestNo', { number: index + 1 }),
            s.customerName?.trim() || t('cafe.guest'),
            guestTabWord(guestStatus(s, waitingOrders(data.orders, s.groupId))),
          ),
          ...(isPhoneGuest(s, orders) ? { icon: 'phone' as const } : {}),
        }))
      : []),
    ...(multiple && table.active
      ? [{ value: NEW_GUEST, label: current === null ? t('dine.newGuestOn') : t('dine.newGuest') }]
      : []),
  ];
  return (
    <ChoiceChips
      choices={choices}
      value={current ? (several ? current.groupId : null) : NEW_GUEST}
      onChange={(value) => {
        if (value === NEW_GUEST) {
          if (current !== null) onNew();
          return;
        }
        const guest = table.sessions.find((s) => s.groupId === value);
        if (guest && guest.groupId !== current?.groupId) onPick(guest);
      }}
      label={t('dine.guestsAt', { table: table.name })}
      layout="scroll"
      testID="order-guests"
    />
  );
}

/** The table, the guest (opens the Guest sheet), the captain, and the Food line with Served. */
function GuestHead({
  table,
  session,
  busy,
  onGuest,
  onCaptain,
  onServed,
}: {
  table: CafeBoardTable;
  session: CafeBoardSession;
  busy: boolean;
  onGuest: () => void;
  onCaptain: () => void;
  onServed: () => void;
}) {
  const { tokens } = useTheme();
  const { state } = useBill();
  const status = guestStatus(session);
  const token = state.bill?.tokenNo?.trim();
  // A guest without a shared bill has only phone orders, each with its own Served.
  const canServe =
    status.food === 'inKitchen' && session.inKitchenCount != null && Boolean(session.purchaseId);
  return (
    <Card testID="order-head">
      <View style={{ gap: tokens.space.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('dine.guestLabel', {
            name: guestName(session),
            phone: '',
            table: table.name,
          })}
          onPress={onGuest}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            flexDirection: 'row',
            alignItems: 'center',
            gap: tokens.space.sm,
            opacity: pressed ? 0.7 : 1,
          })}
          testID="order-guest"
        >
          <AppText variant="heading" style={{ flex: 1 }}>
            {dotJoin(table.name, session.customerName?.trim() || t('cafe.guest'))}
          </AppText>
          {token ? <Chip label={t('dine.token', { token })} testID="order-token" /> : null}
          <Icon name="chevronDown" size={18} color="textSecondary" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onCaptain}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            justifyContent: 'center',
            alignSelf: 'flex-start',
            opacity: pressed ? 0.7 : 1,
          })}
          testID="order-captain"
        >
          <AppText color={session.captainName?.trim() ? 'textSecondary' : 'brand'}>
            {captainLineText(session.captainName)}
          </AppText>
        </Pressable>
        {status.food !== 'none' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
            <AppText style={{ flex: 1 }} testID="order-food">
              <AppText color="textSecondary">{t('dine.foodLabel') + NBSP}</AppText>
              <AppText variant="heading">{status.foodText}</AppText>
            </AppText>
            {canServe ? (
              <SecondaryButton
                label={t('cafe.served')}
                onPress={onServed}
                disabled={busy}
                style={{ width: 120 }}
                testID="order-served"
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function NewGuestHead({ table }: { table: CafeBoardTable }) {
  const { state } = useBill();
  const token = state.bill?.tokenNo?.trim();
  return (
    <Card testID="order-head">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {table.sessions.length ? dotJoin(table.name, t('dine.newGuestOn')) : table.name}
        </AppText>
        {token ? <Chip label={t('dine.token', { token })} testID="order-token" /> : null}
      </View>
    </Card>
  );
}

// ------------------------------------------------------------------ the counter

function CounterOrder({ fromMenu }: { fromMenu: boolean }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const bills = useCafeBills();
  const controller = useCafeBillController(COUNTER);
  const { flash, say } = useFlash();
  const [openBills, setOpenBills] = useState<CafeOpenBill[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [waitingKey, setWaitingKey] = useState(0);
  const leave = useCallback(() => navigation.goBack(), [navigation]);

  if (!controller) return null;
  const currentId = controller.state().bill?.purchaseId ?? null;

  function showOpenBills() {
    setOpenBills(null);
    setChoosing(true);
    client.counterBills().then(setOpenBills, (error: unknown) => {
      setChoosing(false);
      say({ tone: 'danger', text: errorText(error).title });
    });
  }

  const more: MoreRow[] = [
    {
      id: 'open-bills',
      icon: 'receipt',
      label: t('dine.openBills'),
      run: showOpenBills,
    },
  ];

  return (
    <BillScope controller={controller}>
      <OrderView
        key={bills.version()}
        billKey={COUNTER}
        screenTitle={t('cafe.counterOrder')}
        payName={null}
        payGuest={null}
        counter
        tabs={null}
        top={null}
        heading={<CounterHead />}
        more={more}
        newBill={{
          label: t('dine.newBill'),
          run: () => {
            void bills.newCounter();
          },
        }}
        guestMain={null}
        flash={flash}
        say={say}
        onLeave={leave}
        onDone={(done) => {
          // Paid: a new bill for the next customer; the message stays on the screen.
          void bills.newCounter().then(() => {
            say(done);
            setWaitingKey((n) => n + 1);
          });
        }}
        refresh={() => setWaitingKey((n) => n + 1)}
        waitingKey={waitingKey}
        menuTitle={t('cafe.addItems')}
        fromMenu={fromMenu}
      />
      <BottomSheet
        visible={choosing}
        closeLabel={t('dine.close')}
        onClose={() => setChoosing(false)}
        title={t('dine.openBills')}
        testID="open-bills"
      >
        {openBills == null ? (
          <SkeletonList rows={2} testID="open-bills-loading" />
        ) : openBills.length === 0 ? (
          <AppText color="textSecondary" testID="open-bills-none">
            {t('dine.openBillsNone')}
          </AppText>
        ) : (
          <ListCard>
            {openBills.map((open, index) => (
              <ListRow
                key={open.purchaseId}
                icon="receipt"
                label={dotJoin(
                  open.tokenNo?.trim()
                    ? t('dine.token', { token: open.tokenNo.trim() })
                    : t('dine.counter'),
                  open.customerName?.trim(),
                )}
                line={dotJoin(
                  t('cafe.items', { count: open.itemCount }),
                  open.purchaseId === currentId ? t('dine.openBillNow') : null,
                )}
                amount={rupeesShort(open.grandTotal)}
                onPress={() => {
                  setChoosing(false);
                  if (open.purchaseId !== currentId) void bills.openCounter(open.purchaseId);
                }}
                last={index === openBills.length - 1}
                testID={`open-bill-${open.purchaseId}`}
              />
            ))}
          </ListCard>
        )}
      </BottomSheet>
    </BillScope>
  );
}

function CounterHead() {
  const { state } = useBill();
  const token = state.bill?.tokenNo?.trim();
  const customer = state.bill?.customerName?.trim();
  return (
    <Card testID="order-head">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText variant="heading" style={{ flex: 1 }} testID="order-counter-label">
          {dotJoin(token ? t('dine.token', { token }) : t('dine.counter'), customer)}
        </AppText>
      </View>
    </Card>
  );
}

// ------------------------------------------------------------------ the bill part, shared

interface MoreRow {
  id: string;
  icon: Parameters<typeof ListRow>[0]['icon'];
  label: string;
  run: () => void;
}

interface OrderViewProps {
  billKey: string;
  screenTitle: string;
  /** The pay sheet's first word: the table's name; null on the counter (the token or "Counter"). */
  payName: string | null;
  payGuest: string | null;
  counter: boolean;
  /** Why dishes cannot be added on this guest; undefined when they can. */
  locked?: string;
  tabs: ReactNode;
  /** Above the bill: the guest's head and phone orders. */
  top: ReactNode;
  /** The head for a bill without a guest yet (a new guest, the counter). */
  heading: ReactNode;
  more: MoreRow[];
  /** "New bill" / "+ New guest" in the More menu; null when the screen has none. */
  newBill: { label: string; run: () => void } | null;
  /** The bill has nothing to do and the guest has (Served, Free table): the main button does that. */
  guestMain: { label: string; run: () => void } | null;
  flash: Flash | null;
  say: (flash: Flash | null) => void;
  onLeave: () => void;
  /** A round was sent or the bill was paid: a table goes back to the board with the message. */
  onDone: (done: Flash) => void;
  refresh: () => void;
  waitingKey?: number;
  menuTitle: string;
  fromMenu: boolean;
}

const ORDER_TYPES: readonly Choice<CafeOrderType>[] = [
  { value: 'DINE_IN', label: t('cafe.eatHere') },
  { value: 'TAKE_AWAY', label: t('cafe.takeAway') },
];

function OrderView({
  billKey,
  screenTitle,
  payName,
  payGuest,
  counter,
  locked,
  tabs,
  top,
  heading,
  more,
  newBill,
  guestMain,
  flash,
  say,
  onLeave,
  onDone,
  refresh,
  waitingKey,
  menuTitle,
  fromMenu,
}: OrderViewProps) {
  const { client, punchKeys } = useServices();
  const { bill, state } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [counterTakeAway, setCounterTakeAway, prefLoaded] = useCafePref('counterTakeAway', false);
  const [tableTakeAway, setTableTakeAway] = useState(false);
  const [parked, setParked] = useState<CafeOrderType | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmLess, setConfirmLess] = useState<CartLine | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [noting, setNoting] = useState<CartLine | null>(null);
  const [ticketsOpen, setTicketsOpen] = useState(false);
  const [ticketCount, setTicketCount] = useState(0);
  const [paying, setPaying] = useState<PayTarget | null>(null);
  const replayed = useRef(false);
  const running = useRef(false);
  /** What the last payment said; read when the pay sheet closes. */
  const paidMessage = useRef<string | null>(null);

  const current = state.bill;
  const open = billOpen(current);
  const purchaseId = current?.purchaseId ?? null;
  const lines = current && open ? current.items : [];
  const pending = open && current?.status === 'PENDING';
  const action = mainAction(current);
  const takeAway = parked ? parked === 'TAKE_AWAY' : counter ? counterTakeAway : tableTakeAway;
  const orderType: CafeOrderType = takeAway ? 'TAKE_AWAY' : 'DINE_IN';
  const tokenLabel = current?.tokenNo?.trim()
    ? t('dine.token', { token: current.tokenNo.trim() })
    : t('dine.counter');
  const plates = lines.reduce((n, l) => n + Math.max(0, l.quantity), 0);
  const canAdd = !locked && !pending && (current == null || open);

  const readTickets = useCallback(() => {
    if (!purchaseId) return setTicketCount(0);
    client.billKots(purchaseId).then(
      (list) => setTicketCount(list.length),
      () => undefined,
    );
  }, [client, purchaseId]);
  useEffect(readTickets, [readTickets]);

  useEffect(
    () =>
      navigation.addListener('focus', () => {
        void bill.reload().catch(() => undefined);
      }),
    [navigation, bill],
  );

  async function run(name: string, work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(name);
    try {
      await work();
    } catch (error) {
      void actionRefused();
      const text = errorText(error);
      say({ tone: 'danger', text: text.title, line: text.line });
    } finally {
      running.current = false;
      setBusy(null);
      refresh();
    }
  }

  /** KOT: every change saved first, then the press with its parked key. */
  async function sendNow() {
    await bill.settled();
    const id = bill.state().bill?.purchaseId;
    if (!id) return;
    setParked(orderType);
    let made;
    try {
      made = await sendToKitchen({ client, keys: punchKeys }, id, orderType);
    } catch (error) {
      say({ tone: 'danger', text: t('dine.sendFailed', { reason: errorText(error).title }) });
      return;
    } finally {
      setParked((await punchKeys.get(id))?.orderType ?? null);
      await bill.reload().catch(() => undefined);
      readTickets();
    }
    if (!made.length) {
      say({ tone: 'info', text: t('cafe.nothingNew') });
      return;
    }
    const share = { purchaseId: id, kotIds: made.map((ticket) => ticket.kotId), bill: false };
    if (counter) {
      say({ tone: 'success', text: t('dine.sentTickets', { count: made.length }), share });
    } else {
      // A table's round is sent: back to the board, which says so and offers the tickets.
      onDone({ tone: 'success', text: t('dine.sentToKitchen', { table: payName ?? '' }), share });
    }
  }

  // A press whose answer was lost: its key is still parked, so send it again with that key.
  useEffect(() => {
    if (!purchaseId) return;
    let live = true;
    void punchKeys.get(purchaseId).then((punch) => {
      if (!live) return;
      setParked(punch?.orderType ?? null);
      if (punch && !replayed.current) {
        replayed.current = true;
        void run('send', sendNow);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchaseId, punchKeys]);

  function openMenu() {
    if (!canAdd) {
      void actionRefused();
      say({ tone: 'info', text: locked ?? t('cafe.payStarted') });
      return;
    }
    if (fromMenu) navigation.goBack();
    else navigation.navigate('CafeMenu', { bill: billKey, title: menuTitle });
  }

  /** The pay sheet opens on a bill that holds everything on screen. */
  async function openPay() {
    await bill.settled();
    const id = bill.state().bill?.purchaseId;
    if (!id) return;
    setPaying({
      purchaseId: id,
      tableName: payName ?? tokenLabel,
      guest: counter ? bill.state().bill?.customerName ?? null : payGuest,
      counter,
      orderType,
    });
  }

  /** The Pay screen: split or credit, or closing a bill with nothing left to collect. */
  async function openPayScreen(move: boolean) {
    await bill.settled();
    const now = bill.state().bill;
    if (!now) return;
    if (move && now.status !== 'PENDING') {
      await client.setBillStatus({
        purchaseId: now.purchaseId,
        status: 'PENDING',
        paymentMethod: 'CASH',
      });
      await bill.reload().catch(() => undefined);
    }
    navigation.navigate('CafePay', { bill: billKey });
  }

  async function reopen() {
    if (!purchaseId) return;
    await client.setBillStatus({ purchaseId, status: 'CREATED', paymentMethod: 'CASH' });
    await bill.reload();
  }

  async function clearCart() {
    for (const line of [...lines]) {
      if (line.quantity > 0) await bill.remove(line);
    }
  }

  function press(a: MainAction) {
    switch (a.kind) {
      case 'send':
      case 'cancel':
        void run('main', sendNow);
        return;
      case 'pay':
        void run('main', openPay);
        return;
      case 'close':
        void run('main', () => openPayScreen(true));
        return;
      case 'add':
        if (guestMain) guestMain.run();
        else openMenu();
        return;
    }
  }

  // The counter sends from its own row, so its main button is Pay as soon as there is a bill.
  const counterPays = counter && lines.some((l) => l.quantity > 0);
  const shown: MainAction =
    counterPays && (action.kind === 'send' || action.kind === 'cancel')
      ? payAction(current)
      : action;
  const label = shown.kind === 'add' && guestMain ? guestMain.label : mainLabel(shown);
  const caption =
    !counter && action.kind === 'send' && action.partly
      ? t('dine.sendsNew', { count: action.fresh })
      : undefined;
  const sends = action.kind === 'send' || action.kind === 'cancel';
  const newCount = unsentLineCount(lines);

  return (
    <Screen
      title={screenTitle}
      onBack={onLeave}
      backTestID="order-back"
      action={moreAction(() => setMoreOpen(true), 'order-more-open')}
      testID="order"
      footer={
        <SummaryBar
          text={
            lines.length > 0
              ? dotJoin(t('sell.total'), t('cafe.items', { count: plates }))
              : t('cafe.orderNothingYet')
          }
          amount={lines.length > 0 ? rupees(current?.grandTotal) : undefined}
          message={caption}
          messageTone="secondary"
          testID="order-summary"
        >
          {!counter && sends ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: takeAway, disabled: parked != null }}
              accessibilityLabel={t('cafe.takeAway')}
              disabled={parked != null || busy != null}
              onPress={() => setTableTakeAway(!tableTakeAway)}
              style={({ pressed }) => ({
                minHeight: MIN_TOUCH,
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.space.sm,
                opacity: pressed || parked != null ? 0.6 : 1,
              })}
              testID="order-take-away"
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: tokens.radius.sm,
                  borderWidth: 2,
                  borderColor: takeAway ? tokens.color.brand : tokens.color.borderStrong,
                  backgroundColor: takeAway ? tokens.color.brand : tokens.color.bgElevated,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {takeAway ? <Icon name="check" size={16} color="textInverse" /> : null}
              </View>
              <AppText>{t('cafe.takeAway')}</AppText>
            </Pressable>
          ) : null}
          <PrimaryButton
            label={label}
            onPress={() => press(shown)}
            loading={busy === 'main'}
            disabled={state.busy || busy != null}
            testID="order-main"
          />
        </SummaryBar>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              refresh();
              void bill.reload().catch(() => undefined);
            }}
          />
        }
      >
        {tabs}
        {top}
        {heading}
        <FlashNotice flash={flash} say={say} testID="order-flash" />
        {locked ? <Notice tone="info" title={locked} testID="order-locked" /> : null}
        {pending ? (
          <Notice
            tone="info"
            title={t('cafe.payStarted')}
            action={{ label: t('dine.changeOrder'), onPress: () => void run('reopen', reopen) }}
            testID="order-pending"
          />
        ) : null}
        {state.restoring ? (
          <SkeletonList rows={3} testID="order-loading" />
        ) : lines.length === 0 ? (
          locked ? null : (
            <Card testID="order-empty">
              <AppText color="textSecondary">{t('cafe.orderEmpty')}</AppText>
            </Card>
          )
        ) : (
          <>
            <Card flush testID="order-lines">
              {lines.map((line, i) => (
                <OrderLine
                  key={`${line.sellableRef ?? line.inventoryId ?? ''}:${line.lineRef ?? i}`}
                  line={line}
                  index={i}
                  last={i === lines.length - 1}
                  disabled={pending}
                  onNote={
                    purchaseId && canNote(line) && !pending ? () => setNoting(line) : undefined
                  }
                  onMinus={() => {
                    const k = lineKitchen(line);
                    if (line.quantity <= 0) return;
                    // One fewer than the kitchen has: it asks first.
                    if (k.kind === 'sent' || k.kind === 'cancel') {
                      setConfirmLess(line);
                    } else {
                      void run('line', () => bill.change(line, -1));
                    }
                  }}
                  onPlus={() => void run('line', () => bill.change(line, 1))}
                />
              ))}
            </Card>
            {shown.kind !== 'add' ? (
              <SecondaryButton
                label={t('cafe.addItems')}
                icon="plus"
                onPress={openMenu}
                testID="order-add"
              />
            ) : null}
            <Card testID="order-totals">
              <TotalRow label={t('cpay.subtotal')} value={rupees(current?.subTotal)} />
              <TotalRow label={t('sell.gst')} value={rupees(current?.taxTotal)} />
              {(current?.prepaidAmount ?? 0) > 0 ? (
                <TotalRow label={t('cafe.paidFromPhone')} value={rupees(current?.prepaidAmount)} />
              ) : null}
            </Card>
          </>
        )}
        {counter ? (
          <View style={{ gap: tokens.space.sm }} testID="order-counter-kitchen">
            <CounterWaitingStrip refreshKey={waitingKey} />
            {lines.length > 0 ? (
              <>
                <ChoiceChips
                  choices={ORDER_TYPES}
                  value={orderType}
                  onChange={(v) => {
                    // An unsettled press fixes the type: its key replays that round.
                    if (parked == null && prefLoaded) setCounterTakeAway(v === 'TAKE_AWAY');
                  }}
                  label={t('cafe.orderType')}
                  layout="fill"
                  testID="order-type"
                />
                <SecondaryButton
                  label={
                    cancellationOnly(lines)
                      ? t('dine.sendCancellation')
                      : newCount > 0
                      ? t('dine.printKotNew', { count: newCount })
                      : t('dine.printKot')
                  }
                  icon="kitchen"
                  onPress={() => void run('send', sendNow)}
                  loading={busy === 'send'}
                  disabled={state.busy || (busy != null && busy !== 'send')}
                  testID="order-kot"
                />
              </>
            ) : null}
          </View>
        ) : null}
        {ticketCount > 0 ? (
          <TextButton
            label={t('dine.ticketsSent', { count: ticketCount })}
            icon="kitchen"
            onPress={() => setTicketsOpen(true)}
            testID="order-tickets"
          />
        ) : null}
      </ScrollView>

      <ConfirmSheet
        visible={confirmLess != null}
        question={t('cafe.lessQuestion', { name: confirmLess?.name ?? '' })}
        explanation={t('cafe.lessExplanation')}
        confirmLabel={t('cafe.lessConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const line = confirmLess;
          setConfirmLess(null);
          if (line) void run('line', () => bill.change(line, -1));
        }}
        onCancel={() => setConfirmLess(null)}
        testID="order-less"
      />
      <ConfirmSheet
        visible={confirmClear}
        question={
          counter ? t('dine.clearQuestion') : t('dine.clearQuestionTable', { table: payName ?? '' })
        }
        explanation={t('dine.clearExplanation')}
        confirmLabel={t('dine.clearCart')}
        cancelLabel={t('dine.keepItems')}
        onConfirm={() => {
          setConfirmClear(false);
          void run('clear', clearCart);
        }}
        onCancel={() => setConfirmClear(false)}
        testID="order-clear"
      />
      <ConfirmSheet
        visible={confirmCancel}
        question={t('dine.cancelQuestion', { table: payName ?? tokenLabel })}
        explanation={t('dine.cancelExplanation')}
        confirmLabel={t('dine.cancelBill')}
        cancelLabel={t('dine.keepBill')}
        onConfirm={() => {
          setConfirmCancel(false);
          void run('cancel', async () => {
            await bill.discard();
            if (!counter) onLeave();
          });
        }}
        onCancel={() => setConfirmCancel(false)}
        testID="order-cancel"
      />
      {purchaseId ? (
        <LineNoteSheet
          purchaseId={purchaseId}
          line={noting}
          onSaved={() => {
            setNoting(null);
            void bill.reload().catch(() => undefined);
          }}
          onClose={() => setNoting(null)}
        />
      ) : null}
      <KitchenTicketsSheet
        purchaseId={purchaseId}
        visible={ticketsOpen}
        onClose={() => setTicketsOpen(false)}
      />
      <PaySheet
        target={paying}
        onPaid={(message) => {
          paidMessage.current = message;
        }}
        onClose={(paid) => {
          setPaying(null);
          if (paid) {
            onDone({ tone: 'success', text: paidMessage.current ?? '' });
          } else {
            // Not paid: the sheet may have found the bill changed.
            void bill.reload().catch(() => undefined);
          }
        }}
        onSplit={() => {
          setPaying(null);
          void bill.reload().catch(() => undefined);
          navigation.navigate('CafePay', { bill: billKey });
        }}
      />
      <BottomSheet
        visible={moreOpen}
        closeLabel={t('common.cancel')}
        onClose={() => setMoreOpen(false)}
        title={t('common.moreActions')}
        testID="order-more"
      >
        <ListCard>
          {moreRows({
            more,
            newBill,
            canClear: open && !pending && lines.some((l) => l.quantity > 0),
            canCancel: !counter && open && purchaseId != null && !pending,
            customer:
              current && current.status === 'CREATED'
                ? current.customerName?.trim() || t('sell.addCustomer')
                : null,
            hasTickets: purchaseId != null,
          }).map((row, index, all) => (
            <ListRow
              key={row.id}
              icon={row.icon}
              label={row.label}
              onPress={() => {
                setMoreOpen(false);
                row.run();
              }}
              disabled={busy != null}
              last={index === all.length - 1}
              testID={`order-more-${row.id}`}
            />
          ))}
        </ListCard>
      </BottomSheet>
    </Screen>
  );

  function moreRows(has: {
    more: MoreRow[];
    newBill: { label: string; run: () => void } | null;
    canClear: boolean;
    canCancel: boolean;
    customer: string | null;
    hasTickets: boolean;
  }): MoreRow[] {
    return [
      ...(has.newBill ? [{ id: 'new', icon: 'plus' as const, ...has.newBill }] : []),
      ...(has.customer
        ? [
            {
              id: 'customer',
              icon: 'person' as const,
              label: has.customer,
              run: () => navigation.navigate('CafeCustomer', { bill: billKey }),
            },
          ]
        : []),
      ...has.more,
      ...(has.hasTickets
        ? [
            {
              id: 'tickets',
              icon: 'kitchen' as const,
              label: t('cafe.kitchenTickets'),
              run: () => setTicketsOpen(true),
            },
          ]
        : []),
      ...(has.canClear
        ? [
            {
              id: 'clear',
              icon: 'trash' as const,
              label: t('dine.clearCart'),
              run: () => setConfirmClear(true),
            },
          ]
        : []),
      ...(has.canCancel
        ? [
            {
              id: 'cancel',
              icon: 'close' as const,
              label: t('dine.cancelBill'),
              run: () => setConfirmCancel(true),
            },
          ]
        : []),
    ];
  }
}

/** The counter's main button while its row sends: Pay with what is left to collect. */
function payAction(bill: ReturnType<typeof useBill>['state']['bill']): MainAction {
  const due = bill?.prepaidAmount != null ? bill.amountToCollect ?? 0 : bill?.grandTotal;
  return { kind: 'pay', amount: Math.round((due ?? 0) * 100) / 100 };
}

function mainLabel(action: MainAction): string {
  switch (action.kind) {
    case 'send':
      return t('dine.kot');
    case 'cancel':
      return t('dine.sendCancellation');
    case 'pay':
      return t('sell.pay', { amount: rupeesShort(action.amount) });
    case 'close':
      return t('dine.closeBill');
    case 'add':
      return t('cafe.addItems');
  }
}

function kitchenWords(line: CartLine): string | null {
  const k = lineKitchen(line);
  switch (k.kind) {
    case 'none':
      return null;
    case 'unsent':
      return k.sent > 0 ? t('cafe.lineSentAndMore', { count: k.count }) : t('cafe.lineNotSent');
    case 'sent':
      return t('cafe.lineSent', { count: k.count });
    case 'cancel':
      return t('cafe.lineCancel', { count: k.count });
  }
}

function OrderLine({
  line,
  index,
  last,
  disabled,
  onNote,
  onMinus,
  onPlus,
}: {
  line: CartLine;
  index: number;
  last: boolean;
  disabled: boolean;
  /** Opens the kitchen note; absent once all of the line is with the kitchen. */
  onNote?: () => void;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const { tokens } = useTheme();
  const kitchen = kitchenWords(line);
  const extras = (line.extras ?? []).map((e) => e.name).filter(Boolean);
  const k = lineKitchen(line);
  return (
    <View
      style={{
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm + tokens.space.xs,
        gap: tokens.space.xs,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
      testID={`order-line-${index}`}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
        <AppText style={{ flex: 1 }}>{line.name}</AppText>
        <AppText>{rupees(line.totalAmount)}</AppText>
      </View>
      {extras.length > 0 ? (
        <AppText variant="secondary" color="textSecondary">
          {t('cafe.withExtras', { extras: extras.join(', ') })}
        </AppText>
      ) : null}
      {line.note ? (
        <AppText variant="secondary" color="textSecondary" testID={`order-line-${index}-note`}>
          {t('cafe.note', { note: line.note })}
        </AppText>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tokens.space.sm,
        }}
      >
        <View style={{ flexShrink: 1 }}>
          {kitchen ? (
            <Chip
              label={kitchen}
              tone={k.kind === 'unsent' || k.kind === 'cancel' ? 'warning' : 'neutral'}
              icon={k.kind === 'sent' ? 'kitchen' : undefined}
              testID={`order-line-${index}-kitchen`}
            />
          ) : (
            <AppText
              variant="secondary"
              color="textSecondary"
              testID={`order-line-${index}-kitchen`}
            >
              {t('sell.each', { price: rupees(line.priceToRetail) })}
            </AppText>
          )}
        </View>
        {disabled ? (
          <AppText color="textSecondary">{t('dine.qty', { count: line.quantity })}</AppText>
        ) : (
          <QuantityStepper
            quantity={line.quantity}
            onMinus={onMinus}
            onPlus={onPlus}
            minusLabel={t('sell.oneLess', { name: line.name, count: line.quantity })}
            plusLabel={t('sell.oneMore', { name: line.name, count: line.quantity })}
            testID={`order-line-${index}-qty`}
          />
        )}
      </View>
      {onNote ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            line.note
              ? t('dine.editNoteFor', { name: line.name })
              : t('dine.addNoteFor', { name: line.name })
          }
          onPress={onNote}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            justifyContent: 'center',
            alignSelf: 'flex-start',
            opacity: pressed ? 0.7 : 1,
          })}
          testID={`order-line-${index}-note-edit`}
        >
          <AppText color="brand">{line.note ? t('dine.editNote') : t('dine.addNote')}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: tokens.space.xs,
      }}
    >
      <AppText color="textSecondary">{label}</AppText>
      <AppText>{value}</AppText>
    </View>
  );
}
