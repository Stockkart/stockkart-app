/**
 * The sheets a guest's card and the Order screen share (web `GuestSheet.tsx`, `CaptainPicker.tsx`,
 * `CafeOrdersPage.tsx` `MoveTableDialog` / `GroupDialog`, the Free table and Close session
 * confirmations): one is open at a time, named by `dialog`.
 *
 * - Guest: who they are, their captain, when they came, and every action that is not the card's
 *   main button.
 * - Captain: the captain now with Remove, recent names as chips, the staff, a search box that also
 *   takes any other name. One tap saves.
 * - Move: free tables first; a tap moves the guest (it can be moved back the same way).
 * - Merge: the other guests of the table; it cannot be undone, so it asks first.
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import type {
  CafeBoardSession,
  CafeBoardTable,
  CafeTableGroup,
  CaptainChoices,
} from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ConfirmSheet,
  Icon,
  ListCard,
  ListRow,
  MIN_TOUCH,
  Notice,
  SearchField,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { isUnauthorizedDownload } from '../../../lib/invoiceFiles';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import type { Flash } from './boardFlash';
import {
  arrivedAt,
  guestName,
  guestStatus,
  hasPaidBill,
  moveChoices,
  openFor,
  waitingOrders,
} from './boardView';
import {
  CAPTAIN_MAX,
  captainInitials,
  captainList,
  sameCaptain,
  type CaptainEntry,
} from './captains';
import type { CafeBoardData } from './useCafeBoard';
import type { GuestActions } from './useGuestActions';
import { rupeesShort } from '../../../lib/money';

export type GuestDialogKind = 'guest' | 'captain' | 'move' | 'merge' | 'free' | 'close';

export interface GuestDialog {
  kind: GuestDialogKind;
  table: CafeBoardTable;
  session: CafeBoardSession;
  /** The captain picker was opened from the Guest sheet: closing it goes back there. */
  fromGuest?: boolean;
}

export interface GuestSheetsProps {
  dialog: GuestDialog | null;
  setDialog: (dialog: GuestDialog | null) => void;
  data: CafeBoardData;
  actions: GuestActions;
  say: (flash: Flash) => void;
  /** Opens the pay sheet for the guest's bill. */
  onPay: (table: CafeBoardTable, session: CafeBoardSession) => void;
  /** Opens the customer picker of the guest's open bill. */
  onEditCustomer: (table: CafeBoardTable, session: CafeBoardSession) => void;
  /** The guest left the table for good (freed, closed, merged): the Order screen goes back. */
  onGone?: () => void;
}

/** "T1 · Rahul", or only "T1" when the table has one guest and the title is the captain's. */
function titleOf(table: CafeBoardTable, session: CafeBoardSession, always = true): string {
  return always || table.sessions.length > 1 ? dotJoin(table.name, guestName(session)) : table.name;
}

export function GuestSheets(props: GuestSheetsProps) {
  const { dialog, setDialog, actions, data } = props;
  const close = () => setDialog(null);
  // The board is read every few seconds: the sheets show the guest as the server has them now.
  const table = dialog
    ? data.board?.tables.find((tb) => tb.id === dialog.table.id) ?? dialog.table
    : null;
  const session = dialog
    ? table?.sessions.find((s) => s.groupId === dialog.session.groupId) ?? dialog.session
    : null;
  const at = dialog && table && session ? { ...dialog, table, session } : null;
  const who = at ? guestName(at.session) : '';

  return (
    <>
      <GuestSheet {...props} at={at?.kind === 'guest' ? at : null} />
      <CaptainSheet
        at={at?.kind === 'captain' ? at : null}
        refresh={data.refresh}
        onDone={() => (at?.fromGuest ? setDialog({ ...at, kind: 'guest' }) : close())}
      />
      <MoveSheet at={at?.kind === 'move' ? at : null} data={data} say={props.say} onClose={close} />
      <MergeSheet
        at={at?.kind === 'merge' ? at : null}
        data={data}
        say={props.say}
        onClose={close}
        onMerged={() => {
          close();
          props.onGone?.();
        }}
      />
      <ConfirmSheet
        visible={at?.kind === 'free'}
        question={t('cafe.freeQuestion', { table: at?.table.name ?? '' })}
        explanation={t('dine.freeExplanation', { name: who })}
        confirmLabel={t('cafe.freeTable')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const target = at;
          close();
          if (target) {
            void actions.free(target.session).then((done) => {
              if (done) props.onGone?.();
            });
          }
        }}
        onCancel={close}
        testID="guest-free"
      />
      <ConfirmSheet
        visible={at?.kind === 'close'}
        question={t('dine.closeQuestion')}
        explanation={t('dine.closeExplanation', { name: who })}
        confirmLabel={t('dine.closeSession')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const target = at;
          close();
          if (target) {
            void actions.closeSession(target.session).then((done) => {
              if (done) props.onGone?.();
            });
          }
        }}
        onCancel={close}
        testID="guest-close"
      />
    </>
  );
}

function GuestSheet({
  at,
  setDialog,
  data,
  actions,
  say,
  onPay,
  onEditCustomer,
}: GuestSheetsProps & { at: GuestDialog | null }) {
  const services = useServices();
  const { client, invoices, session: auth } = services;
  const { tokens } = useTheme();
  const [phone, setPhone] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const purchaseId = at?.session.purchaseId ?? null;
  const visible = at != null;

  // The bill knows the customer's number; a phone order's is used when there is no bill.
  useEffect(() => {
    setPhone(null);
    if (!visible || !purchaseId) return;
    let live = true;
    client.bill(purchaseId).then(
      (bill) => {
        if (live) setPhone(bill?.customerPhone?.trim() || null);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client, purchaseId, visible]);

  if (!at) {
    return (
      <BottomSheet visible={false} closeLabel={t('dine.close')} onClose={() => undefined}>
        {null}
      </BottomSheet>
    );
  }
  const { table, session } = at;
  const close = () => setDialog(null);
  const waiting = waitingOrders(data.orders, session.groupId);
  const status = guestStatus(session, waiting);
  const number = phone || waiting.find((o) => o.customerPhone)?.customerPhone?.trim() || '';
  const who = session.customerName?.trim() || t('common.unnamed');
  const time = openFor(session.openedAt, data.loadedAt);
  const kind = status.main?.kind;
  const sends = kind === 'send' || kind === 'accept';
  const stopped = actions.busy != null || sharing;
  const paidBill = hasPaidBill(session);
  const captain = session.captainName?.trim() ?? '';
  const due = session.amountDue ?? 0;
  const then = (act: () => void) => () => {
    close();
    act();
  };

  /** The bill on paper: the shared bill, else the bills of paid orders already in the kitchen. */
  async function printBill() {
    const ids = purchaseId
      ? [purchaseId]
      : data.cooking
          .filter((o) => o.groupId === session.groupId && o.billed && o.purchaseId)
          .map((o) => o.purchaseId as string);
    if (!ids.length) {
      say({ tone: 'info', text: t('dine.noBillYet', { table: table.name }) });
      return;
    }
    setSharing(true);
    try {
      for (const id of ids) await invoices.share(client.invoicePdf(id), id, 'Invoice');
    } catch (error) {
      if (isUnauthorizedDownload(error)) auth.sessionEnded();
      else say({ tone: 'danger', text: errorText(error).title });
    } finally {
      setSharing(false);
    }
  }

  const rows: Array<{
    id: string;
    icon: Parameters<typeof ListRow>[0]['icon'];
    label: string;
    run: () => void;
    loading?: boolean;
  }> = [
    {
      id: 'bill',
      icon: 'receipt',
      label: t('dine.printBill'),
      run: () => void printBill(),
      loading: sharing,
    },
    // Money due while the main button sends to the kitchen: paying stays one tap away.
    ...(sends && due > 0
      ? [
          {
            id: 'pay',
            icon: 'payment' as const,
            label: t('sell.pay', { amount: rupeesShort(due) }),
            run: then(() => onPay(table, session)),
          },
        ]
      : []),
    // An older API does not say what is unsent, so the card cannot offer it as the main button.
    ...(!sends && purchaseId && session.unsentCount == null
      ? [
          {
            id: 'send',
            icon: 'kitchen' as const,
            label: t('dine.kot'),
            run: then(() => void actions.send(table, session)),
          },
        ]
      : []),
    ...(status.undoServed
      ? [
          {
            id: 'unserved',
            icon: 'returns' as const,
            label: t('dine.notServedYet'),
            run: then(() => void actions.serve(table, session, true)),
          },
        ]
      : []),
    // Food still in the kitchen: freeing the table is not the next step, so it waits here.
    ...(status.freeInMenu
      ? [
          {
            id: 'free',
            icon: 'table' as const,
            label: t('cafe.freeTable'),
            run: () => setDialog({ ...at, kind: 'free' }),
          },
        ]
      : []),
    // A paid guest stays where they are.
    ...(!paidBill && table.active
      ? [
          {
            id: 'move',
            icon: 'chevron' as const,
            label: t('dine.moveTable'),
            run: () => setDialog({ ...at, kind: 'move' }),
          },
        ]
      : []),
    ...(table.sessions.length > 1 && !paidBill
      ? [
          {
            id: 'merge',
            icon: 'team' as const,
            label: t('dine.merge'),
            run: () => setDialog({ ...at, kind: 'merge' }),
          },
        ]
      : []),
  ];

  return (
    <BottomSheet
      visible
      closeLabel={t('dine.close')}
      onClose={close}
      title={titleOf(table, session)}
      testID="guest-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        <ListCard testID="guest-facts">
          <ListRow
            icon="person"
            label={number ? dotJoin(who, number) : who}
            line={
              // Only an open bill can take another customer.
              purchaseId && session.billStatus === 'CREATED'
                ? t('dine.editCustomer')
                : t('dine.customer')
            }
            onPress={
              purchaseId && session.billStatus === 'CREATED'
                ? then(() => onEditCustomer(table, session))
                : undefined
            }
            testID="guest-customer"
          />
          <ListRow
            icon="staff"
            label={captain ? t('dine.captainIs', { name: captain }) : t('dine.captainNone')}
            line={captain ? t('dine.changeCaptain') : t('dine.pickCaptain')}
            onPress={() => setDialog({ ...at, kind: 'captain', fromGuest: true })}
            testID="guest-captain"
          />
          <ListRow
            icon="clock"
            label={t('dine.came', {
              when: dotJoin(arrivedAt(session.openedAt, data.loadedAt), time),
            })}
            line={dotJoin(
              t('dine.foodLine', { text: status.foodText }),
              t('dine.billLine', { text: status.billText }),
            )}
            last
            testID="guest-came"
          />
        </ListCard>
        <ListCard testID="guest-actions">
          {rows.map((row, index) => (
            <ListRow
              key={row.id}
              icon={row.icon}
              label={row.label}
              onPress={row.run}
              disabled={stopped && !row.loading}
              loading={row.loading}
              last={index === rows.length - 1}
              testID={`guest-action-${row.id}`}
            />
          ))}
        </ListCard>
      </View>
    </BottomSheet>
  );
}

function CaptainSheet({
  at,
  refresh,
  onDone,
}: {
  at: GuestDialog | null;
  refresh: () => Promise<void> | void;
  onDone: () => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [choices, setChoices] = useState<CaptainChoices | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const visible = at != null;

  useEffect(() => {
    if (!visible) return;
    setSearch('');
    setFailure(null);
    let live = true;
    client.captainChoices().then(
      (next) => {
        if (live) setChoices(next);
      },
      // The picker still takes a typed name.
      () => {
        if (live) setChoices({ people: [], recent: [] });
      },
    );
    return () => {
      live = false;
    };
  }, [client, visible]);

  if (!at) {
    return (
      <BottomSheet visible={false} closeLabel={t('dine.close')} onClose={() => undefined}>
        {null}
      </BottomSheet>
    );
  }
  const now = at.session.captainName?.trim() ?? '';
  const list = captainList(choices, search);
  const searching = search.trim() !== '';

  async function pick(name: string) {
    if (saving || !at) return;
    if (sameCaptain(name, now)) return onDone();
    setSaving(true);
    setFailure(null);
    try {
      await client.setCaptain(at.session.groupId, name);
      await refresh();
      onDone();
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  const row = (entry: CaptainEntry, last: boolean) => {
    const chosen = sameCaptain(entry.name, now);
    return (
      <ListRow
        key={entry.name}
        icon="person"
        label={entry.name}
        line={chosen ? t('dine.captainNow') : undefined}
        trailing={chosen ? <Icon name="check" size={20} color="success" /> : undefined}
        onPress={() => void pick(entry.name)}
        disabled={saving}
        last={last}
        accessibilityLabel={
          chosen
            ? t('dine.captainNowLabel', { name: entry.name })
            : t('dine.captainPick', { name: entry.name })
        }
        testID={`captain-${entry.name}`}
      />
    );
  };

  return (
    <BottomSheet
      visible
      closeLabel={at.fromGuest ? t('common.back') : t('dine.close')}
      onClose={onDone}
      title={t('dine.pickCaptainFor', { title: titleOf(at.table, at.session, false) })}
      testID="captain-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? (
          <Notice tone="danger" title={errorText(failure).title} testID="captain-error" />
        ) : null}
        {now ? (
          <ListCard>
            <ListRow
              icon="check"
              label={t('dine.captainNowIs', { name: now })}
              line={t('dine.removeCaptain')}
              onPress={() => void pick('')}
              disabled={saving}
              last
              testID="captain-remove"
            />
          </ListCard>
        ) : null}
        <SearchField
          value={search}
          onChangeText={(text) => setSearch(text.slice(0, CAPTAIN_MAX))}
          placeholder={t('dine.captainSearch')}
          label={t('dine.captainSearch')}
          clearLabel={t('common.clear')}
          testID="captain-search"
        />
        {!searching && list.recent.length ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary">
              {t('dine.captainRecent')}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
              {list.recent.map((entry) => {
                const chosen = sameCaptain(entry.name, now);
                return (
                  <Pressable
                    key={entry.name}
                    accessibilityRole="button"
                    accessibilityLabel={
                      chosen
                        ? t('dine.captainNowLabel', { name: entry.name })
                        : t('dine.captainPick', { name: entry.name })
                    }
                    accessibilityState={{ selected: chosen, disabled: saving }}
                    disabled={saving}
                    onPress={() => void pick(entry.name)}
                    style={({ pressed }) => ({
                      minHeight: MIN_TOUCH,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: tokens.space.xs,
                      paddingHorizontal: tokens.space.md,
                      borderRadius: tokens.radius.card,
                      borderWidth: chosen ? 2 : 1,
                      borderColor: chosen ? tokens.color.brand : tokens.color.borderStrong,
                      backgroundColor: tokens.color.bgElevated,
                      opacity: pressed || saving ? 0.6 : 1,
                    })}
                    testID={`captain-recent-${entry.name}`}
                  >
                    <AppText variant="secondary" color="textSecondary">
                      {captainInitials(entry.name)}
                    </AppText>
                    <AppText>{entry.name}</AppText>
                    {chosen ? <Icon name="check" size={18} color="success" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {choices == null ? (
          <SkeletonList rows={3} testID="captain-loading" />
        ) : list.staff.length || list.typed ? (
          <View style={{ gap: tokens.space.xs }}>
            {list.staff.length ? (
              <AppText variant="secondary" color="textSecondary">
                {searching ? t('dine.captainMatches') : t('dine.captainStaff')}
              </AppText>
            ) : null}
            <ListCard testID="captain-list">
              {list.staff.map((entry, index) =>
                row(entry, index === list.staff.length - 1 && !list.typed),
              )}
              {list.typed ? (
                <ListRow
                  icon="plus"
                  label={t('dine.captainUse', { name: list.typed })}
                  onPress={() => void pick(list.typed ?? '')}
                  disabled={saving}
                  last
                  testID="captain-use"
                />
              ) : null}
            </ListCard>
          </View>
        ) : !list.recent.length ? (
          <AppText color="textSecondary" testID="captain-empty">
            {t('dine.captainType')}
          </AppText>
        ) : null}
      </View>
    </BottomSheet>
  );
}

function MoveSheet({
  at,
  data,
  say,
  onClose,
}: {
  at: GuestDialog | null;
  data: CafeBoardData;
  say: (flash: Flash) => void;
  onClose: () => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [moving, setMoving] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const visible = at != null;
  useEffect(() => {
    if (visible) setFailure(null);
  }, [visible]);

  if (!at) {
    return (
      <BottomSheet visible={false} closeLabel={t('dine.close')} onClose={() => undefined}>
        {null}
      </BottomSheet>
    );
  }
  const name = guestName(at.session);
  const choices = moveChoices(
    data.board?.tables ?? [],
    at.table.id,
    data.board?.multipleCustomers ?? true,
  );

  async function move(tableId: string, tableName: string) {
    if (moving || !at) return;
    setMoving(tableId);
    setFailure(null);
    try {
      await client.moveGroupToTable(at.session.groupId, tableId);
      await data.refresh();
      say({ tone: 'success', text: t('dine.moved', { name, table: tableName }) });
      onClose();
    } catch (error) {
      setFailure(error);
      void data.refresh();
    } finally {
      setMoving(null);
    }
  }

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('dine.moveTitle', { name })}
      testID="move-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary" testID="move-explanation">
          {t('dine.moveExplanation', { name, table: at.table.name })}
        </AppText>
        {failure ? (
          <Notice tone="danger" title={errorText(failure).title} testID="move-error" />
        ) : null}
        {choices.length ? (
          <ListCard testID="move-list">
            {choices.map((choice, index) => (
              <ListRow
                key={choice.tableId}
                icon="table"
                label={choice.label}
                onPress={() => void move(choice.tableId, choice.name)}
                loading={moving === choice.tableId}
                disabled={moving != null && moving !== choice.tableId}
                last={index === choices.length - 1}
                testID={`move-to-${choice.tableId}`}
              />
            ))}
          </ListCard>
        ) : (
          <AppText testID="move-none">{t('dine.moveNone')}</AppText>
        )}
      </View>
    </BottomSheet>
  );
}

function MergeSheet({
  at,
  data,
  say,
  onClose,
  onMerged,
}: {
  at: GuestDialog | null;
  data: CafeBoardData;
  say: (flash: Flash) => void;
  onClose: () => void;
  onMerged: () => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [groups, setGroups] = useState<CafeTableGroup[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [into, setInto] = useState<CafeTableGroup | null>(null);
  const [merging, setMerging] = useState(false);
  const visible = at != null;

  useEffect(() => {
    if (!visible) return;
    setGroups(null);
    setFailure(null);
    setInto(null);
    let live = true;
    client.tableGroups().then(
      (next) => {
        if (live) setGroups(next);
      },
      (error: unknown) => {
        if (live) setFailure(error);
      },
    );
    return () => {
      live = false;
    };
  }, [client, visible]);

  if (!at) {
    return (
      <BottomSheet visible={false} closeLabel={t('dine.close')} onClose={() => undefined}>
        {null}
      </BottomSheet>
    );
  }
  const name = guestName(at.session);
  const others = (groups ?? []).filter(
    (g) => g.tableId === at.table.id && g.id !== at.session.groupId,
  );
  const labelOf = (g: CafeTableGroup) =>
    dotJoin(guestName({ customerName: g.customerName, openedAt: g.openedAt }), g.customerPhone);

  async function merge(target: CafeTableGroup) {
    if (merging || !at) return;
    setMerging(true);
    setFailure(null);
    try {
      await client.mergeGroup(at.session.groupId, target.id);
      await data.refresh();
      say({ tone: 'success', text: t('dine.merged') });
      onMerged();
    } catch (error) {
      setFailure(error);
      void data.refresh();
    } finally {
      setMerging(false);
    }
  }

  return (
    <>
      <BottomSheet
        visible={into == null}
        closeLabel={t('common.cancel')}
        onClose={onClose}
        title={t('dine.mergeTitle', { name })}
        testID="merge-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          {failure ? (
            <Notice tone="danger" title={errorText(failure).title} testID="merge-error" />
          ) : groups == null ? (
            <SkeletonList rows={2} testID="merge-loading" />
          ) : others.length ? (
            <ListCard testID="merge-list">
              {others.map((g, index) => (
                <ListRow
                  key={g.id}
                  icon="person"
                  label={labelOf(g)}
                  onPress={() => setInto(g)}
                  disabled={merging}
                  last={index === others.length - 1}
                  testID={`merge-into-${g.id}`}
                />
              ))}
            </ListCard>
          ) : (
            <AppText testID="merge-none">{t('dine.mergeNone', { table: at.table.name })}</AppText>
          )}
        </View>
      </BottomSheet>
      <ConfirmSheet
        visible={into != null}
        question={t('dine.mergeQuestion', { name, into: into ? labelOf(into) : '' })}
        explanation={t('dine.mergeExplanation')}
        confirmLabel={t('dine.mergeConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const target = into;
          setInto(null);
          if (target) void merge(target);
        }}
        onCancel={() => setInto(null)}
        testID="merge-confirm"
      />
    </>
  );
}
