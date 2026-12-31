/**
 * One order: a table's session or the counter bill. The dishes with their kitchen state ("Not sent
 * yet", "Sent 2", "1 cancelled, not sent"), − / + per line, the server's total, and one main
 * button that follows the order (`orderView.mainAction`): Send to kitchen (N) → Pay → Served →
 * Free table. "Add items" opens the menu. Guest phone orders of the table show at the top, each
 * with its own one button (take payment, check a payment the guest says they made, send to the
 * kitchen, served, hand money back) and Reject under "More".
 *
 * Send to kitchen first waits for every bill change to reach the server, then presses with a
 * parked idempotency key (`punchKeys.ts`), so a lost answer never cooks twice; the tickets made
 * can be shared as PDFs (a printer app, WhatsApp). The phone, kitchen and session lists are read
 * again every 5 s while the screen is in front.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import type { CartLine } from '../../api/contracts';
import type {
  CafeKitchen,
  CafeOrderType,
  CafeTableOrder,
  KotTicket,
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
  ListCard,
  ListRow,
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
import { isUnauthorizedDownload } from '../../lib/invoiceFiles';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import type { CafeTableRef, RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { webLink } from '../featureMap';
import { COUNTER, useCafeBillController } from './CafeBills';
import {
  billOpen,
  canReject,
  istTime,
  lineKitchen,
  mainAction,
  needsCashier,
  phoneOrderAction,
  plateCount,
  type MainAction,
} from './orderView';
import { PhoneMoneySheet } from './PhoneMoneySheet';
import { sendToKitchen } from './punchKeys';
import { POLL_MS } from './tablesView';
import { usePolling } from './usePolling';

export function CafeOrderScreen() {
  const route = useRoute<RouteProp<RootParams, 'CafeOrder'>>();
  const navigation = useNavigation<RootNavigation>();
  const params = route.params;
  const controller = useCafeBillController(params?.bill ?? COUNTER);
  if (!controller) {
    return (
      <Screen title={t('cafe.orderTitle')} onBack={() => navigation.goBack()} testID="order">
        <Notice tone="info" title={t('cafe.orderGone')} testID="order-gone" />
      </Screen>
    );
  }
  return (
    <BillScope controller={controller}>
      <OrderBody
        billKey={params?.bill ?? COUNTER}
        table={params?.table ?? null}
        fromMenu={params?.fromMenu === true}
      />
    </BillScope>
  );
}

type SessionData = { orders: CafeTableOrder[]; kitchen: CafeKitchen };

type Sent =
  | { kind: 'tickets'; tickets: KotTicket[]; billError?: string | null }
  | { kind: 'nothing' };

function sameSession(
  order: CafeTableOrder,
  groupId: string | null,
  purchaseId: string | null,
): boolean {
  return (
    (groupId != null && order.groupId === groupId) ||
    (purchaseId != null && order.purchaseId === purchaseId)
  );
}

const ORDER_TYPES: readonly Choice<CafeOrderType>[] = [
  { value: 'DINE_IN', label: t('cafe.eatHere') },
  { value: 'TAKE_AWAY', label: t('cafe.takeAway') },
];

function OrderBody({
  billKey,
  table,
  fromMenu,
}: {
  billKey: string;
  table: CafeTableRef | null;
  fromMenu: boolean;
}) {
  const { client, punchKeys, invoices, session, openUrl, webUrl } = useServices();
  const { bill, state } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [data, setData] = useState<SessionData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [orderType, setOrderType] = useState<CafeOrderType>('DINE_IN');
  const [parked, setParked] = useState(false);
  const [money, setMoney] = useState<{ order: CafeTableOrder; kind: 'pay' | 'refund' } | null>(
    null,
  );
  const [rejecting, setRejecting] = useState<CafeTableOrder | null>(null);
  const [orderMore, setOrderMore] = useState<CafeTableOrder | null>(null);
  const [more, setMore] = useState(false);
  const [confirmLess, setConfirmLess] = useState<CartLine | null>(null);
  const [confirmFree, setConfirmFree] = useState(false);
  const [tickets, setTickets] = useState<KotTicket[] | null>(null);
  const replayed = useRef(false);

  const current = state.bill;
  const purchaseId = current?.purchaseId ?? table?.purchaseId ?? null;
  const lines = current && billOpen(current) ? current.items : [];

  const refresh = useCallback(() => {
    if (!table) return;
    Promise.all([client.tableOrders(), client.tableKitchen()]).then(
      ([orders, kitchen]) => setData({ orders, kitchen }),
      () => undefined,
    );
  }, [client, table]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  usePolling(refresh, POLL_MS);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        void bill.reload().catch(() => undefined);
      }),
    [navigation, bill],
  );

  const groupId =
    table?.groupId ??
    data?.orders.find((o) => o.purchaseId != null && o.purchaseId === purchaseId)?.groupId ??
    data?.kitchen.cooking.find((o) => o.purchaseId != null && o.purchaseId === purchaseId)
      ?.groupId ??
    null;
  const phoneOrders = (data?.orders ?? []).filter(
    (o) => !o.counter && sameSession(o, groupId, purchaseId) && needsCashier(o),
  );
  const cooking = (data?.kitchen.cooking ?? []).filter((o) => sameSession(o, groupId, purchaseId));
  const paidOnly =
    table != null &&
    groupId != null &&
    data != null &&
    phoneOrders.length === 0 &&
    cooking.length === 0 &&
    !lines.some((l) => l.quantity > 0);
  const action = mainAction({ bill: current, cooking: cooking.length, paidOnly });

  // A press whose answer was lost: its key is still parked, so send it again with that key.
  useEffect(() => {
    if (!purchaseId) return;
    let live = true;
    void punchKeys.get(purchaseId).then((punch) => {
      if (!live) return;
      setParked(punch != null);
      if (punch && !replayed.current) {
        replayed.current = true;
        setOrderType(punch.orderType);
        void run('send', sendNow);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchaseId, punchKeys]);

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    setFailure(null);
    try {
      await work();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function sendNow() {
    await bill.settled();
    const id = bill.state().bill?.purchaseId;
    if (!id) return;
    setParked(true);
    try {
      const made = await sendToKitchen({ client, keys: punchKeys }, id, orderType);
      setSent(made.length > 0 ? { kind: 'tickets', tickets: made } : { kind: 'nothing' });
    } finally {
      setParked((await punchKeys.get(id)) != null);
      await bill.reload().catch(() => undefined);
    }
  }

  async function served() {
    for (const order of cooking) await client.setTableOrderServed(order.id, true);
  }

  async function freeTable() {
    if (!groupId) return;
    await client.closeSession(groupId);
    navigation.goBack();
  }

  function openMenu() {
    if (fromMenu) navigation.goBack();
    else
      navigation.navigate('CafeMenu', {
        bill: billKey,
        title: table ? t('cafe.addTo', { table: table.tableName }) : t('cafe.addItems'),
      });
  }

  function pay() {
    if (billKey === COUNTER) navigation.navigate('Pay');
    else navigation.navigate('CafePay', { bill: billKey });
  }

  async function shareTickets(list: KotTicket[]) {
    try {
      for (const ticket of list) {
        await invoices.share(
          client.kotPdf(ticket.kotId),
          `${ticket.kotNo}-${ticket.department}`,
          'KOT',
        );
      }
    } catch (error) {
      if (isUnauthorizedDownload(error)) session.sessionEnded();
      else setFailure(error);
    }
  }

  function press(a: MainAction) {
    switch (a.kind) {
      case 'send':
      case 'cancel':
        void run('main', sendNow);
        return;
      case 'pay':
        pay();
        return;
      case 'served':
        void run('main', served);
        return;
      case 'free':
        setConfirmFree(true);
        return;
      case 'add':
        openMenu();
        return;
    }
  }

  function phoneAction(order: CafeTableOrder) {
    const a = phoneOrderAction(order);
    switch (a.kind) {
      case 'pay':
      case 'check':
        setMoney({ order, kind: 'pay' });
        return;
      case 'handBack':
        setMoney({ order, kind: 'refund' });
        return;
      case 'kitchen':
        void run(`order-${order.id}`, async () => {
          const result = await client.sendTableOrderToKitchen(order.id);
          setSent({ kind: 'tickets', tickets: result.tickets ?? [], billError: result.billError });
          await bill.reload().catch(() => undefined);
        });
        return;
      case 'served':
        void run(`order-${order.id}`, async () => {
          await client.setTableOrderServed(order.id, true);
        });
        return;
      case 'none':
        return;
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const title = table
    ? current?.tokenNo
      ? t('cafe.tableToken', { table: table.tableName, token: current.tokenNo })
      : table.tableName
    : current?.tokenNo
    ? t('cafe.counterToken', { token: current.tokenNo })
    : t('cafe.counterOrder');
  // A table's first dish opens a new guest when the table has none yet; while a phone order of
  // this guest has no bill, its dishes must reach the kitchen first or they would split the guest.
  const addBlocked = table != null && !current && phoneOrders.length > 0;

  const canAdd = !addBlocked && !(current != null && !billOpen(current));
  const plates = lines.reduce((n, l) => n + Math.max(0, l.quantity), 0);

  return (
    <Screen
      title={title}
      onBack={() => navigation.goBack()}
      backTestID="order-back"
      action={moreAction(() => setMore(true), 'order-more-open')}
      testID="order"
      footer={
        <SummaryBar
          text={
            lines.length > 0
              ? dotJoin(t('sell.total'), t('cafe.items', { count: plates }))
              : t('cafe.orderNothingYet')
          }
          amount={lines.length > 0 ? rupees(current?.grandTotal) : undefined}
          testID="order-summary"
        >
          {billKey === COUNTER && (action.kind === 'send' || action.kind === 'cancel') ? (
            <ChoiceChips
              choices={ORDER_TYPES}
              value={orderType}
              onChange={(v) => !parked && setOrderType(v)}
              label={t('cafe.orderType')}
              layout="fill"
              testID="order-type"
            />
          ) : null}
          <PrimaryButton
            label={mainLabel(action, current?.grandTotal ?? null)}
            onPress={() => press(action)}
            loading={busy === 'main'}
            disabled={
              state.busy ||
              busy != null ||
              (action.kind === 'add' && addBlocked) ||
              (action.kind === 'free' && !groupId)
            }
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
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="order-error"
          />
        ) : null}
        {sent ? (
          sent.kind === 'nothing' ? (
            <Notice tone="info" title={t('cafe.nothingNew')} testID="order-sent" />
          ) : (
            <Notice
              tone={sent.billError ? 'warning' : 'success'}
              title={
                sent.tickets.length > 0
                  ? t('cafe.sentTickets', { tickets: ticketWords(sent.tickets) })
                  : t('cafe.sentNoTicket')
              }
              line={sent.billError ?? undefined}
              action={
                sent.tickets.length > 0
                  ? {
                      label: t('cafe.shareTickets'),
                      icon: 'share',
                      onPress: () => void shareTickets(sent.tickets),
                    }
                  : undefined
              }
              testID="order-sent"
            />
          )
        ) : null}
        {current?.status === 'PENDING' && table ? (
          <Notice tone="info" title={t('cafe.payStarted')} testID="order-pending" />
        ) : null}
        {phoneOrders.map((order) => (
          <PhoneOrderCard
            key={order.id}
            order={order}
            busy={busy === `order-${order.id}`}
            onAction={() => phoneAction(order)}
            onMore={() => setOrderMore(order)}
          />
        ))}
        {state.restoring ? (
          <SkeletonList rows={3} testID="order-loading" />
        ) : lines.length === 0 ? (
          <Card testID="order-empty">
            <AppText color="textSecondary">
              {addBlocked ? t('cafe.sendPhoneFirst') : t('cafe.orderEmpty')}
            </AppText>
          </Card>
        ) : (
          <>
            <Card flush testID="order-lines">
              {lines.map((line, i) => (
                <OrderLine
                  key={`${line.sellableRef ?? line.inventoryId ?? ''}:${line.lineRef ?? i}`}
                  line={line}
                  index={i}
                  last={i === lines.length - 1}
                  onMinus={() => {
                    const k = lineKitchen(line);
                    if (line.quantity <= 0) return;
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
            {action.kind !== 'add' ? (
              <SecondaryButton
                label={t('cafe.addItems')}
                icon="plus"
                onPress={openMenu}
                disabled={!canAdd}
                testID="order-add"
              />
            ) : null}
            {action.kind !== 'served' && cooking.length > 0 ? (
              <TextButton
                label={t('cafe.servedCount', { count: cooking.length })}
                onPress={() => void run('served', served)}
                loading={busy === 'served'}
                testID="order-served"
              />
            ) : null}
            <Card testID="order-totals">
              <TotalRow label={t('sell.gst')} value={rupees(current?.taxTotal)} />
              {current?.prepaidAmount != null ? (
                <TotalRow label={t('cafe.paidFromPhone')} value={rupees(current.prepaidAmount)} />
              ) : null}
            </Card>
          </>
        )}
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
        visible={confirmFree}
        question={t('cafe.freeQuestion', { table: table?.tableName ?? '' })}
        explanation={t('cafe.freeExplanation')}
        confirmLabel={t('cafe.freeTable')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmFree(false);
          void run('main', freeTable);
        }}
        onCancel={() => setConfirmFree(false)}
        testID="order-free"
      />
      <ConfirmSheet
        visible={rejecting != null}
        question={t('cafe.rejectQuestion', { number: rejecting?.orderNo ?? '' })}
        explanation={t('cafe.rejectExplanation')}
        confirmLabel={t('cafe.reject')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const order = rejecting;
          setRejecting(null);
          if (order) {
            void run(`order-${order.id}`, async () => {
              await client.rejectTableOrder(order.id);
            });
          }
        }}
        onCancel={() => setRejecting(null)}
        testID="order-reject"
      />
      {money ? (
        <PhoneMoneySheet
          order={money.order}
          kind={money.kind}
          onDone={() => {
            setMoney(null);
            refresh();
          }}
          onClose={() => setMoney(null)}
        />
      ) : null}
      <BottomSheet
        visible={orderMore != null}
        closeLabel={t('common.cancel')}
        onClose={() => setOrderMore(null)}
        title={t('common.moreActions')}
        testID="order-phone-more"
      >
        <ListCard>
          {orderMore && phoneOrderAction(orderMore).kind === 'check' ? (
            <ListRow
              icon="cross"
              label={t('cafe.notReceived')}
              onPress={() => {
                const order = orderMore;
                setOrderMore(null);
                setRejecting(order);
              }}
              testID="order-phone-not-received"
            />
          ) : null}
          {orderMore && canReject(orderMore) ? (
            <ListRow
              icon="close"
              label={t('cafe.reject')}
              onPress={() => {
                const order = orderMore;
                setOrderMore(null);
                setRejecting(order);
              }}
              testID="order-phone-reject"
            />
          ) : null}
          <ListRow
            icon="computer"
            label={t('cafe.editOnComputer')}
            line={t('cafe.editOnComputerLine')}
            onPress={() => {
              setOrderMore(null);
              openUrl(webLink(webUrl, { path: '/dashboard/cafe-orders' }));
            }}
            last
            testID="order-phone-computer"
          />
        </ListCard>
      </BottomSheet>
      <BottomSheet
        visible={more}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        title={t('common.moreActions')}
        testID="order-more"
      >
        <ListCard>
          {action.kind !== 'add' && canAdd ? (
            <ListRow
              icon="plus"
              label={t('cafe.addItems')}
              onPress={() => {
                setMore(false);
                openMenu();
              }}
              testID="order-more-add"
            />
          ) : null}
          {current && current.status === 'CREATED' ? (
            <ListRow
              icon="person"
              label={current.customerName || t('sell.addCustomer')}
              line={current.customerName ? undefined : t('sell.customerOptional')}
              onPress={() => {
                setMore(false);
                if (billKey === COUNTER) navigation.navigate('Customer');
                else navigation.navigate('CafeCustomer', { bill: billKey });
              }}
              testID="order-more-customer"
            />
          ) : null}
          {purchaseId ? (
            <ListRow
              icon="kitchen"
              label={t('cafe.kitchenTickets')}
              onPress={() => {
                setMore(false);
                void client.billKots(purchaseId).then(setTickets, setFailure);
              }}
              testID="order-more-tickets"
            />
          ) : null}
          {table && groupId && action.kind !== 'free' ? (
            <ListRow
              icon="table"
              label={t('cafe.freeTable')}
              line={t('cafe.freeTableLine')}
              onPress={() => {
                setMore(false);
                setConfirmFree(true);
              }}
              testID="order-more-free"
            />
          ) : null}
          {billKey === COUNTER && current && lines.length > 0 ? (
            <ListRow
              icon="trash"
              label={t('sell.discard')}
              onPress={() => {
                setMore(false);
                void run('discard', () => bill.discard());
              }}
              testID="order-more-discard"
            />
          ) : null}
          <ListRow
            icon="computer"
            label={t('cafe.moreOnComputer')}
            line={t('common.openOnComputer')}
            onPress={() => {
              setMore(false);
              openUrl(webLink(webUrl, { path: '/dashboard/cafe-orders' }));
            }}
            last
            testID="order-more-computer"
          />
        </ListCard>
      </BottomSheet>
      <BottomSheet
        visible={tickets != null}
        closeLabel={t('common.cancel')}
        onClose={() => setTickets(null)}
        testID="order-tickets"
        title={t('cafe.kitchenTickets')}
      >
        {tickets && tickets.length === 0 ? (
          <AppText color="textSecondary">{t('cafe.noTickets')}</AppText>
        ) : (
          <ListCard>
            {(tickets ?? []).map((ticket, i, all) => (
              <ListRow
                key={ticket.kotId}
                icon="share"
                label={ticketWords([ticket])}
                line={dotJoin(
                  ticket.kind === 'CANCEL' ? t('cafe.cancelTicket') : null,
                  istTime(ticket.createdAt),
                )}
                onPress={() => void shareTickets([ticket])}
                last={i === all.length - 1}
                testID={`order-ticket-${ticket.kotId}`}
              />
            ))}
          </ListCard>
        )}
      </BottomSheet>
    </Screen>
  );
}

/** "KOT 14 · Kitchen, KOT 15 · Bar". */
export function ticketWords(tickets: readonly KotTicket[]): string {
  return tickets
    .map((k) => t('cafe.ticket', { number: k.kotNo, station: stationName(k.department) }))
    .join(', ');
}

/** `KITCHEN` → "Kitchen". */
export function stationName(department: string | null | undefined): string {
  const d = (department ?? '').trim();
  if (!d) return t('cafe.kitchen');
  return d[0].toUpperCase() + d.slice(1).toLowerCase();
}

function mainLabel(action: MainAction, total: number | null): string {
  switch (action.kind) {
    case 'send':
      return t('cafe.sendToKitchen', { count: action.count });
    case 'cancel':
      return t('cafe.sendCancel', { count: action.count });
    case 'pay':
      return t('sell.pay', { amount: rupees(total) });
    case 'served':
      return t('cafe.served');
    case 'free':
      return t('cafe.freeTable');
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
  onMinus,
  onPlus,
}: {
  line: CartLine;
  index: number;
  last: boolean;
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
        <AppText variant="secondary" color="textSecondary">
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
        <QuantityStepper
          quantity={line.quantity}
          onMinus={onMinus}
          onPlus={onPlus}
          minusLabel={t('sell.oneLess', { name: line.name, count: line.quantity })}
          plusLabel={t('sell.oneMore', { name: line.name, count: line.quantity })}
          testID={`order-line-${index}-qty`}
        />
      </View>
    </View>
  );
}

function phoneStatusWords(order: CafeTableOrder): string {
  const a = phoneOrderAction(order);
  switch (a.kind) {
    case 'pay':
      return t('cafe.phoneWaitingPay');
    case 'check':
      return a.claimedAt
        ? t('cafe.phoneSaysPaidAt', { time: istTime(a.claimedAt) })
        : t('cafe.phoneSaysPaid');
    case 'kitchen':
      return order.kotPending ? t('cafe.phoneNotFinished') : t('cafe.phoneWaiting');
    case 'served':
      return t('cafe.phoneInKitchen');
    case 'handBack':
      return t('cafe.phoneOwed', { amount: rupees(Math.abs(order.balance ?? order.paid ?? 0)) });
    case 'none':
      return '';
  }
}

function phoneButton(order: CafeTableOrder): string | null {
  const a = phoneOrderAction(order);
  switch (a.kind) {
    case 'pay':
      return t('cafe.takePayment');
    case 'check':
      return t('cafe.confirmPayment');
    case 'kitchen':
      return t('cafe.sendOrder');
    case 'served':
      return t('cafe.served');
    case 'handBack':
      return t('cafe.handBack');
    case 'none':
      return null;
  }
}

function PhoneOrderCard({
  order,
  busy,
  onAction,
  onMore,
}: {
  order: CafeTableOrder;
  busy: boolean;
  onAction: () => void;
  onMore: () => void;
}) {
  const { tokens } = useTheme();
  const button = phoneButton(order);
  return (
    <Card testID={`phone-order-${order.id}`}>
      <View style={{ gap: tokens.space.xs }}>
        <AppText variant="heading">
          {t('cafe.phoneOrder', {
            number: order.orderNo,
            name: order.customerName || t('cafe.guest'),
          })}
        </AppText>
        <AppText variant="secondary" color="textSecondary">
          {dotJoin(
            t('cafe.items', { count: plateCount(order) }),
            rupees(order.amount),
            phoneStatusWords(order),
          )}
        </AppText>
        {order.lines.map((line, i) => (
          <AppText key={`${line.sellableRef}:${i}`} variant="secondary" color="textSecondary">
            {t('cafe.phoneLine', { count: line.quantity, name: line.name })}
          </AppText>
        ))}
        <View style={{ gap: tokens.space.xs, paddingTop: tokens.space.sm }}>
          {button ? (
            <PrimaryButton
              label={button}
              onPress={onAction}
              loading={busy}
              testID={`phone-order-${order.id}-action`}
            />
          ) : null}
          <TextButton
            label={t('cafe.more')}
            onPress={onMore}
            testID={`phone-order-${order.id}-more`}
          />
        </View>
      </View>
    </Card>
  );
}

function TotalRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: tokens.space.xs,
      }}
    >
      <AppText
        variant={strong ? 'heading' : 'body'}
        color={strong ? 'textPrimary' : 'textSecondary'}
      >
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'body'}>{value}</AppText>
    </View>
  );
}
