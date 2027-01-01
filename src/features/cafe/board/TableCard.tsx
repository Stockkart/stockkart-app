/**
 * A taken table on the Orders board, laid out for a phone (web `TableCard.tsx`): the table's name
 * with its state in words and colour, then one block per guest: name (opens the Guest sheet), how
 * long they have been there and what they ordered, where the food is, where the money is, the
 * captain, and the ONE main button, with Served beside Pay while food is in the kitchen.
 *
 * Tap zones are side by side, never one inside another: the header opens the guest who needs the
 * cashier most, a guest's lines open that guest, the name opens the Guest sheet, the captain line
 * the picker. A free table is a small tile, "+ Order".
 */
import { Pressable, View } from 'react-native';

import type { CafeBoardSession, CafeBoardTable, CafeTableOrder } from '../../../api/cafeContracts';
import {
  AppText,
  Chip,
  Icon,
  MIN_TOUCH,
  PrimaryButton,
  SecondaryButton,
  type ChipTone,
  type IconName,
} from '../../../components';
import { t } from '../../../i18n';
import { dotJoin, NBSP } from '../../../lib/text';
import { useTheme, type ColorToken } from '../../../theme';
import {
  STATE_WORDS,
  guestStatus,
  isPhoneGuest,
  itemsLabel,
  openFor,
  tableState,
  waitingOrders,
  type MainKind,
  type TableState,
} from './boardView';
import { captainLineText } from './captains';

/** The table's own colour as the nearest app token (the app has no table palette of its own). */
const STRIPE: Record<string, ColorToken> = {
  navy: 'brand',
  teal: 'success',
  indigo: 'borderStrong',
  rose: 'danger',
  amber: 'accent',
};

const STATE_CHIP: Record<Exclude<TableState, 'free'>, { tone: ChipTone; icon: IconName }> = {
  attention: { tone: 'danger', icon: 'bell' },
  toPay: { tone: 'success', icon: 'payment' },
  paid: { tone: 'neutral', icon: 'check' },
};

/** Main buttons that are not a next step forward are drawn as outlines, as on the web. */
const OUTLINE: ReadonlySet<MainKind> = new Set<MainKind>(['return', 'free', 'closeBill']);

export interface TableCardProps {
  table: CafeBoardTable;
  orders: readonly CafeTableOrder[];
  cooking: readonly CafeTableOrder[];
  delivered: readonly CafeTableOrder[];
  /** The time of the last board read: a card counts minutes only while its data is fresh. */
  now: number;
  /** The guest an action is running for. */
  busy: string | null;
  /** Opens the order: on that guest, or without one on the guest who needs the cashier most. */
  onOpen: (session?: CafeBoardSession) => void;
  onGuest: (session: CafeBoardSession) => void;
  onCaptain: (session: CafeBoardSession) => void;
  onMain: (session: CafeBoardSession, kind: MainKind) => void;
  onServed: (session: CafeBoardSession) => void;
}

export function TableCard(props: TableCardProps) {
  const { table, orders, onOpen } = props;
  const { tokens } = useTheme();
  const state = tableState(table, (s) => waitingOrders(orders, s.groupId));
  const chip = state === 'free' ? null : STATE_CHIP[state];
  const stripe = table.color ? STRIPE[table.color] : undefined;
  return (
    <View
      style={{
        borderRadius: tokens.radius.card,
        borderWidth: state === 'attention' ? 2 : 1,
        borderColor: state === 'attention' ? tokens.color.danger : tokens.color.borderDefault,
        backgroundColor: tokens.color.bgElevated,
        overflow: 'hidden',
        flexDirection: 'row',
      }}
      testID={`table-${table.id}`}
    >
      {stripe ? (
        <View
          style={{ width: 6, backgroundColor: tokens.color[stripe] }}
          testID={`table-${table.id}-stripe`}
        />
      ) : null}
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('dine.tableLabel', {
            table: table.name,
            state: t(STATE_WORDS[state]),
          })}
          onPress={() => onOpen()}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            flexDirection: 'row',
            alignItems: 'center',
            gap: tokens.space.sm,
            paddingHorizontal: tokens.space.md,
            paddingTop: tokens.space.sm,
            opacity: pressed ? 0.7 : 1,
          })}
          testID={`table-${table.id}-open`}
        >
          <AppText variant="heading" style={{ flex: 1 }}>
            {table.name}
          </AppText>
          {chip ? (
            <Chip
              label={t(STATE_WORDS[state])}
              tone={chip.tone}
              icon={chip.icon}
              testID={`table-${table.id}-state`}
            />
          ) : null}
        </Pressable>
        {table.sessions.map((session, index) => (
          <GuestBlock
            key={session.groupId}
            {...props}
            session={session}
            // Two guests at one table are numbered, so one's "Paid" is not read as the other's.
            guestNo={table.sessions.length > 1 ? index + 1 : undefined}
            divider={index > 0}
          />
        ))}
      </View>
    </View>
  );
}

function GuestBlock({
  table,
  session,
  guestNo,
  divider,
  orders,
  cooking,
  delivered,
  now,
  busy,
  onOpen,
  onGuest,
  onCaptain,
  onMain,
  onServed,
}: TableCardProps & { session: CafeBoardSession; guestNo?: number; divider: boolean }) {
  const { tokens } = useTheme();
  const waiting = waitingOrders(orders, session.groupId);
  const status = guestStatus(session, waiting);
  const phone = isPhoneGuest(session, [...orders, ...cooking, ...delivered]);
  const time = openFor(session.openedAt, now);
  const name = session.customerName?.trim() || t('cafe.guest');
  const id = `table-${table.id}-guest-${session.groupId}`;
  const stopped = busy != null;
  const mine = busy === session.groupId;
  const main = status.main;
  const needsFood =
    status.food === 'waiting' || status.food === 'notFinished' || status.food === 'notSent';
  const MainButton = main && OUTLINE.has(main.kind) ? SecondaryButton : PrimaryButton;

  return (
    <View
      style={{
        paddingHorizontal: tokens.space.md,
        paddingBottom: tokens.space.md,
        paddingTop: divider ? tokens.space.sm : 0,
        marginTop: divider ? 0 : 0,
        gap: tokens.space.xs,
        borderTopWidth: divider ? 1 : 0,
        borderTopColor: tokens.color.borderDefault,
      }}
      testID={id}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('dine.guestLabel', {
          name: guestNo ? t('cafe.guestN', { number: guestNo, name }) : name,
          phone: phone ? t('dine.phoneOrderMark') : '',
          table: table.name,
        })}
        onPress={() => onGuest(session)}
        style={({ pressed }) => ({
          minHeight: MIN_TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          opacity: pressed ? 0.7 : 1,
        })}
        testID={`${id}-name`}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          {guestNo ? (
            <AppText variant="secondary" color="textSecondary">
              {t('dine.guestNo', { number: guestNo })}
            </AppText>
          ) : null}
          <AppText variant="heading">{name}</AppText>
        </View>
        {phone ? (
          <Chip label={t('dine.phone')} icon="phone" tone="accent" testID={`${id}-phone`} />
        ) : null}
        <Icon name="chevronDown" size={18} color="textSecondary" />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('dine.openGuestLabel', { name, table: table.name })}
        onPress={() => onOpen(session)}
        style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.7 : 1 })}
        testID={`${id}-open`}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs }}>
          <AppText color="textSecondary" style={{ flexShrink: 1 }} testID={`${id}-items`}>
            {dotJoin(time, itemsLabel(session))}
          </AppText>
          <Icon name="chevron" size={16} color="textSecondary" />
        </View>
        <AppText testID={`${id}-food`}>
          <AppText color="textSecondary">{t('dine.foodLabel') + NBSP}</AppText>
          <AppText color={needsFood ? 'danger' : 'textPrimary'}>{status.foodText}</AppText>
        </AppText>
        <AppText testID={`${id}-bill`}>
          <AppText color="textSecondary">{t('dine.billLabel') + NBSP}</AppText>
          <AppText
            color={
              status.bill === 'claim'
                ? 'danger'
                : status.bill === 'paid'
                ? 'success'
                : 'textPrimary'
            }
          >
            {status.billText}
          </AppText>
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dotJoin(captainLineText(session.captainName), table.name, name)}
        onPress={() => onCaptain(session)}
        style={({ pressed }) => ({
          minHeight: MIN_TOUCH,
          justifyContent: 'center',
          alignSelf: 'flex-start',
          opacity: pressed ? 0.7 : 1,
        })}
        testID={`${id}-captain`}
      >
        <AppText color={session.captainName?.trim() ? 'textSecondary' : 'brand'}>
          {captainLineText(session.captainName)}
        </AppText>
      </Pressable>
      {main ? (
        <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
          <MainButton
            label={main.label}
            onPress={() => onMain(session, main.kind)}
            loading={mine}
            // Check payment only opens the order; everything else waits for the action running.
            disabled={main.kind === 'checkPayment' ? false : stopped}
            style={{ flex: 1.6 }}
            testID={`${id}-main`}
          />
          {/* Food in the kitchen while money is due: Served beside Pay. */}
          {status.served ? (
            <SecondaryButton
              label={t('cafe.served')}
              accessibilityLabel={dotJoin(t('cafe.served'), table.name, name)}
              onPress={() => onServed(session)}
              disabled={stopped}
              style={{ flex: 1 }}
              testID={`${id}-served`}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A free table: the whole tile is the button. */
export function FreeTile({ table, onPress }: { table: CafeBoardTable; onPress: () => void }) {
  const { tokens } = useTheme();
  const stripe = table.color ? STRIPE[table.color] : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('dine.tableLabel', { table: table.name, state: t(STATE_WORDS.free) })}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 64,
        justifyContent: 'center',
        paddingVertical: tokens.space.sm,
        paddingHorizontal: tokens.space.sm,
        gap: 2,
        borderRadius: tokens.radius.card,
        borderWidth: 1,
        borderColor: tokens.color.borderDefault,
        borderLeftWidth: stripe ? 6 : 1,
        borderLeftColor: stripe ? tokens.color[stripe] : tokens.color.borderDefault,
        backgroundColor: tokens.color.bgSurface,
        opacity: pressed ? 0.7 : 1,
      })}
      testID={`table-${table.id}`}
    >
      <AppText variant="heading">{table.name}</AppText>
      <AppText variant="secondary" color="textSecondary">
        {t('dine.addOrder')}
      </AppText>
    </Pressable>
  );
}
