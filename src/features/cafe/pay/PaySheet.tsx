/**
 * The cafe's quick pay sheet, over the board, the Order screen and the counter (web
 * `plugins/cafe/src/ui/PaySheet.tsx`): the amount once and big, Cash or Online in one tap.
 *
 * - The bill is read when the sheet opens: the amount shown is the amount charged.
 * - Cash opens "Cash received" (blank = the exact amount; quick notes; the change to hand back; a
 *   short amount cannot be confirmed). Online is one tap.
 * - New items go to the kitchen first ("Send & pay"), with the parked idempotency key: a kitchen
 *   failure takes no payment; a payment failure after a send leaves only the tickets to share.
 * - Paying makes the payment page's two calls, bill to PENDING and then COMPLETED. If the bill's
 *   amount changed in between, or the second call fails, the bill goes back to CREATED.
 * - One request per tap: a ref guards the second tap that state would let through.
 * - "Share bill" (the web's "Print bill" tick) is remembered on the phone: when on, the paid bill
 *   (with the round's tickets, as one PDF) is shared after paying; a failed share says "Paid. Bill
 *   not shared" with Share again.
 * - "Split / Credit" moves the bill to PENDING and hands over to the Pay screen.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { CafeBill, CafeOrderType } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  FormField,
  Icon,
  MIN_TOUCH,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SkeletonList,
  TextButton,
  type IconName,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { isUnauthorizedDownload } from '../../../lib/invoiceFiles';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { useCafePref } from '../board/devicePrefs';
import { shareRound } from '../kitchen/roundPrint';
import { sendToKitchen } from '../punchKeys';
import {
  amountToCollect,
  billBreakdown,
  breakdownAmountText,
  cashQuickAmounts,
  changeDue,
  paidMessage,
  parseCash,
  payAmountText,
  payLines,
  payPayload,
  staysTaken,
  summaryText,
  tenderLabel,
  unsentCount,
  type PayTender,
} from './paySheet';

export interface PayTarget {
  purchaseId: string;
  /** The table's name, or the counter's "Token 14" / "Counter". */
  tableName: string;
  /** The guest's name for the title; none on the counter without a customer. */
  guest?: string | null;
  /** A counter bill: no table is kept for its food, and the board is not read after paying. */
  counter?: boolean;
  /** How unsent items go to the kitchen when paying sends them first. */
  orderType?: CafeOrderType;
}

export interface PaySheetProps {
  /** The bill to pay; null hides the sheet. */
  target: PayTarget | null;
  /** The sale is saved (the sheet may still be sharing the bill). `message` is what to tell. */
  onPaid: (message: string) => void;
  /** The sheet is done: closed without paying, or paid and shared. */
  onClose: (paid: boolean) => void;
  /** "Split / Credit": the bill is PENDING now; open the Pay screen for it. */
  onSplit: (purchaseId: string) => void;
}

const TENDERS: readonly { tender: PayTender; icon: IconName; caption: boolean }[] = [
  { tender: 'CASH', icon: 'payment', caption: false },
  { tender: 'ONLINE', icon: 'phone', caption: true },
];

export function PaySheet({ target, onPaid, onClose, onSplit }: PaySheetProps) {
  if (!target) {
    return (
      <BottomSheet visible={false} closeLabel={t('dine.close')} onClose={() => undefined}>
        {null}
      </BottomSheet>
    );
  }
  return (
    <PaySheetBody
      key={target.purchaseId}
      target={target}
      onPaid={onPaid}
      onClose={onClose}
      onSplit={onSplit}
    />
  );
}

function PaySheetBody({
  target,
  onPaid,
  onClose,
  onSplit,
}: Omit<PaySheetProps, 'target'> & { target: PayTarget }) {
  const services = useServices();
  const { client, punchKeys, invoices, session } = services;
  const { tokens } = useTheme();
  const { purchaseId, tableName, counter = false, orderType = 'DINE_IN' } = target;
  const who = target.guest?.trim();
  const title = who
    ? t('cpay.titleGuest', { table: tableName, name: who })
    : t('cpay.title', { table: tableName });

  const [data, setData] = useState<CafeBill | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [shareBill, setShareBill] = useCafePref('shareBill', true);
  const [saving, setSaving] = useState<PayTender | 'more' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'pay' | 'sharing' | 'notShared'>('pay');
  const [resharing, setResharing] = useState(false);
  /** Cash tapped: the "Cash received" step, which shows the change before it is saved. */
  const [cashStep, setCashStep] = useState(false);
  const [cashText, setCashText] = useState('');
  const [showItems, setShowItems] = useState(false);
  // State lags a second tap in the same tick; the ref does not.
  const busy = useRef(false);
  const paid = useRef(false);
  /** The tickets this sheet's Send & pay made: shared with the bill, or alone if paying fails. */
  const sentKots = useRef<string[]>([]);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const read = () =>
    client.cafeBill(purchaseId).then(
      (bill) => {
        if (!live.current) return;
        setData(bill);
        setLoadError(null);
      },
      (failure: unknown) => {
        if (live.current) setLoadError(failure);
      },
    );
  useEffect(() => {
    void read();
    // Read once when the sheet opens: the amount shown is the amount charged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchaseId]);

  const amount = data ? amountToCollect(data) : 0;
  const open = data ? data.status === 'CREATED' || data.status === 'PENDING' : false;
  const canPay = open && amount > 0;
  const unsent = unsentCount(data?.items);
  const lines = payLines(data?.items);
  // Items not sent yet go to the kitchen first: a paid bill can no longer be sent.
  const sendsFirst = canPay && unsent > 0;

  const messageOf = (failure: unknown) => errorText(failure).title;

  /** Sends the new items; false when the kitchen did not get them. */
  async function sendFirst(): Promise<boolean> {
    try {
      const tickets = await sendToKitchen({ client, keys: punchKeys }, purchaseId, orderType);
      sentKots.current = [...sentKots.current, ...tickets.map((ticket) => ticket.kotId)];
      return true;
    } catch (failure) {
      setError(t('cpay.notSent', { reason: messageOf(failure) }));
      return false;
    }
  }

  /** The bill ready for payment; true when this call moved it there. */
  async function startPayment(): Promise<boolean> {
    if (!data || data.status === 'PENDING') return false;
    const pending = await client.setBillStatus({
      purchaseId,
      status: 'PENDING',
      paymentMethod: 'CASH',
    });
    if (typeof pending?.grandTotal === 'number' && amountToCollect(pending) !== amount) {
      await client.setBillStatus({ purchaseId, status: 'CREATED', paymentMethod: 'CASH' });
      throw new Error(t('cpay.billChanged'));
    }
    return true;
  }

  async function share(): Promise<boolean> {
    try {
      const kots = sentKots.current;
      if (kots.length) await shareRound(services, purchaseId, kots, shareBill);
      else await invoices.share(client.invoicePdf(purchaseId), purchaseId, 'Invoice');
      return true;
    } catch (failure) {
      if (isUnauthorizedDownload(failure)) session.sessionEnded();
      return false;
    }
  }

  async function pay(tender: PayTender, change = 0) {
    if (busy.current || !canPay) return;
    busy.current = true;
    setSaving(tender);
    setError(null);
    let moved = false;
    let sent = false;
    if (sendsFirst) {
      if (!(await sendFirst())) {
        busy.current = false;
        if (live.current) setSaving(null);
        return;
      }
      sent = true;
    }
    try {
      moved = await startPayment();
      await client.setBillStatus(payPayload(purchaseId, tender, amount));
    } catch (failure) {
      if (moved) {
        // Back to an open bill, so the order can still be opened and changed.
        await client
          .setBillStatus({ purchaseId, status: 'CREATED', paymentMethod: 'CASH' })
          .catch(() => undefined);
      }
      void actionRefused();
      const reason =
        failure instanceof Error && failure.message === t('cpay.billChanged')
          ? failure.message
          : messageOf(failure);
      // The kitchen has the round: its tickets are shared now, without the unpaid bill.
      const kots = sentKots.current;
      if (kots.length) {
        sentKots.current = [];
        void shareRound(services, purchaseId, kots, false).catch(() => undefined);
      }
      busy.current = false;
      if (live.current) {
        setError(sent ? dotJoin(reason, t('cpay.kotWasSent')) : reason);
        setSaving(null);
        void read();
      }
      return;
    }
    // The board read again says whether the guest keeps the table until Served. A failed read
    // only loses the hint; the next poll shows the table as it is.
    const board = counter ? null : await client.tableBoard().catch(() => null);
    paid.current = true;
    onPaid(
      paidMessage(tableName, amount, tender, {
        staysTaken: staysTaken(board, purchaseId),
        sent,
        change,
      }),
    );
    if (!shareBill && !sentKots.current.length) return onClose(true);
    if (live.current) setPhase('sharing');
    if (await share()) onClose(true);
    else if (live.current) setPhase('notShared');
  }

  async function moreOptions() {
    if (busy.current || !data) return;
    busy.current = true;
    setSaving('more');
    setError(null);
    try {
      if (data.status !== 'PENDING') {
        await client.setBillStatus({ purchaseId, status: 'PENDING', paymentMethod: 'CASH' });
      }
      onSplit(purchaseId);
    } catch (failure) {
      setError(messageOf(failure));
      busy.current = false;
      setSaving(null);
    }
  }

  if (phase === 'notShared') {
    return (
      <BottomSheet
        visible
        closeLabel={t('dine.close')}
        onClose={() => onClose(true)}
        title={title}
        testID="pay-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          <Notice
            tone="warning"
            title={
              sentKots.current.length
                ? shareBill
                  ? t('cpay.notSharedBoth')
                  : t('cpay.notSharedKot')
                : t('cpay.notSharedBill')
            }
            testID="pay-not-shared"
          />
          <PrimaryButton
            label={t('cpay.shareAgain')}
            icon="share"
            loading={resharing}
            onPress={() => {
              setResharing(true);
              void share().then((done) => {
                if (done) onClose(true);
                else if (live.current) setResharing(false);
              });
            }}
            testID="pay-share-again"
          />
        </View>
      </BottomSheet>
    );
  }

  const received = parseCash(cashText);
  // Blank means the exact amount: Cash, then Confirm, pays in two taps.
  const change = received === null ? 0 : changeDue(amount, received);
  const short = received !== null && change < 0;
  const stopped = saving !== null || phase === 'sharing';
  const prepaid = Boolean(data?.prepaidAmount);

  return (
    <BottomSheet
      visible
      closeLabel={t('dine.close')}
      // Nothing closes the sheet while a payment is being saved.
      onClose={() => (stopped ? undefined : onClose(paid.current))}
      title={title}
      testID="pay-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        {loadError && !data ? (
          <Notice
            tone="danger"
            title={messageOf(loadError)}
            action={{ label: t('common.retry'), onPress: () => void read() }}
            testID="pay-load-error"
          />
        ) : !data ? (
          <SkeletonList rows={2} testID="pay-loading" />
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: tokens.space.xs }}>
              <AppText variant="secondary" color="textSecondary">
                {prepaid ? t('cpay.toCollect') : t('cpay.toPay')}
              </AppText>
              <AppText variant="title" testID="pay-amount">
                {payAmountText(amount)}
              </AppText>
              {lines.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showItems }}
                  onPress={() => setShowItems(!showItems)}
                  style={{
                    minHeight: MIN_TOUCH,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: tokens.space.xs,
                    paddingHorizontal: tokens.space.sm,
                  }}
                  testID="pay-summary"
                >
                  <AppText color="textSecondary" align="center" style={{ flexShrink: 1 }}>
                    {summaryText(data)}
                  </AppText>
                  <Icon
                    name={showItems ? 'chevronUp' : 'chevronDown'}
                    size={18}
                    color="textSecondary"
                  />
                </Pressable>
              ) : null}
            </View>
            {showItems && lines.length ? (
              <View
                style={{
                  padding: tokens.space.md,
                  gap: tokens.space.sm,
                  borderRadius: tokens.radius.card,
                  borderWidth: 1,
                  borderColor: tokens.color.borderDefault,
                  backgroundColor: tokens.color.bgSurface,
                }}
                testID="pay-receipt"
              >
                {lines.map((line) => (
                  <View key={line.key} style={{ gap: 2 }}>
                    <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                      <AppText style={{ flex: 1 }}>
                        {t('cafe.phoneLine', { count: line.quantity, name: line.name })}
                      </AppText>
                      <AppText>{breakdownAmountText(line.amount)}</AppText>
                    </View>
                    {line.detail ? (
                      <AppText variant="secondary" color="textSecondary">
                        {line.detail}
                      </AppText>
                    ) : null}
                  </View>
                ))}
                <View
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: tokens.color.borderDefault,
                    paddingTop: tokens.space.sm,
                    gap: tokens.space.xs,
                  }}
                >
                  {billBreakdown(data)
                    // The total is the big amount above; a bill paid in part keeps it here.
                    .filter((row) => row.id !== 'total' || prepaid)
                    .map((row) => (
                      <View
                        key={row.id}
                        style={{ flexDirection: 'row', gap: tokens.space.sm }}
                        testID={`pay-row-${row.id}`}
                      >
                        <AppText
                          variant={row.strong ? 'heading' : 'body'}
                          color={row.strong ? 'textPrimary' : 'textSecondary'}
                          style={{ flex: 1 }}
                        >
                          {row.label}
                        </AppText>
                        <AppText variant={row.strong ? 'heading' : 'body'}>
                          {breakdownAmountText(row.amount)}
                        </AppText>
                      </View>
                    ))}
                </View>
              </View>
            ) : null}
            {!open ? (
              <Notice tone="info" title={t('cpay.closed')} testID="pay-closed" />
            ) : amount <= 0 ? (
              <Notice tone="info" title={t('cpay.nothingLeft')} testID="pay-nothing" />
            ) : null}
            {sendsFirst ? (
              <Notice
                tone="info"
                icon="kitchen"
                title={t('cpay.sendsFirst', { count: unsent })}
                testID="pay-sends-first"
              />
            ) : null}
            {error ? <Notice tone="danger" title={error} testID="pay-error" /> : null}
            {cashStep ? (
              <View style={{ gap: tokens.space.md }} testID="pay-cash-step">
                <FormField
                  label={t('cpay.cashReceived')}
                  value={cashText}
                  onChangeText={setCashText}
                  numeric="decimal"
                  prefix="₹"
                  placeholder={payAmountText(amount).replace(/^₹\s*/, '')}
                  editable={!stopped}
                  testID="pay-cash-received"
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
                  {[null, ...cashQuickAmounts(amount)].map((note) => {
                    const on =
                      note === null ? received === null || received === amount : received === note;
                    return (
                      <Pressable
                        key={note ?? 'exact'}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on, disabled: stopped }}
                        disabled={stopped}
                        onPress={() => setCashText(note === null ? '' : String(note))}
                        style={({ pressed }) => ({
                          minHeight: MIN_TOUCH,
                          justifyContent: 'center',
                          paddingHorizontal: tokens.space.md,
                          borderRadius: tokens.radius.card,
                          borderWidth: on ? 2 : 1,
                          borderColor: on ? tokens.color.brand : tokens.color.borderStrong,
                          backgroundColor: tokens.color.bgElevated,
                          opacity: pressed ? 0.7 : 1,
                        })}
                        testID={`pay-quick-${note ?? 'exact'}`}
                      >
                        <AppText>{note === null ? t('cpay.exact') : payAmountText(note)}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: tokens.space.sm,
                    padding: tokens.space.md,
                    borderRadius: tokens.radius.card,
                    backgroundColor: short ? tokens.color.dangerSoft : tokens.color.bgSurface,
                  }}
                  accessibilityLiveRegion="polite"
                  testID="pay-change"
                >
                  <AppText color="textSecondary" style={{ flexShrink: 1 }}>
                    {short ? t('cpay.shortBy') : t('cpay.returnToGuest')}
                  </AppText>
                  <AppText variant="title" color={short ? 'danger' : 'textPrimary'}>
                    {payAmountText(Math.abs(change))}
                  </AppText>
                </View>
                <PrimaryButton
                  label={
                    sendsFirst
                      ? t('cpay.sendAndPay', { amount: payAmountText(amount) })
                      : t('cpay.confirmCash', { amount: payAmountText(amount) })
                  }
                  loading={saving === 'CASH'}
                  disabled={!canPay || stopped}
                  onPress={() => {
                    // The button is never dead: a short amount says why under the amount.
                    if (short) void actionRefused();
                    else void pay('CASH', change);
                  }}
                  testID="pay-confirm-cash"
                />
                <TextButton
                  label={t('common.back')}
                  disabled={stopped}
                  onPress={() => setCashStep(false)}
                  testID="pay-cash-back"
                />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                {TENDERS.map(({ tender, icon, caption }) => {
                  const solid = tender === 'CASH';
                  const off = !canPay || stopped;
                  const ink = solid ? 'textInverse' : 'textPrimary';
                  return (
                    <Pressable
                      key={tender}
                      accessibilityRole="button"
                      accessibilityLabel={
                        tender === 'ONLINE' && sendsFirst
                          ? t('cpay.sendAndPayOnline', { amount: payAmountText(amount) })
                          : dotJoin(tenderLabel(tender), caption ? t('cpay.onlineCaption') : null)
                      }
                      accessibilityState={{ disabled: off, busy: saving === tender }}
                      disabled={off}
                      onPress={() => {
                        if (tender === 'CASH') {
                          setError(null);
                          setCashText('');
                          setCashStep(true);
                        } else {
                          void pay(tender);
                        }
                      }}
                      style={({ pressed }) => ({
                        flex: 1,
                        minHeight: 96,
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: tokens.space.xs,
                        padding: tokens.space.sm,
                        borderRadius: tokens.radius.card,
                        borderWidth: solid ? 0 : 1,
                        borderColor: tokens.color.borderStrong,
                        backgroundColor: solid ? tokens.color.brand : tokens.color.bgElevated,
                        opacity: off ? 0.5 : pressed ? 0.85 : 1,
                      })}
                      testID={`pay-${tender.toLowerCase()}`}
                    >
                      <Icon name={icon} size={28} color={ink} />
                      <AppText variant="heading" color={ink}>
                        {tenderLabel(tender)}
                      </AppText>
                      {caption ? (
                        <AppText variant="secondary" color="textSecondary" align="center">
                          {t('cpay.onlineCaption')}
                        </AppText>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            )}
            {!cashStep ? (
              <View style={{ gap: tokens.space.xs }}>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: shareBill, disabled: stopped }}
                  accessibilityLabel={t('cpay.shareBillLabel', {
                    state: shareBill ? t('dine.on') : t('dine.off'),
                  })}
                  disabled={stopped}
                  onPress={() => setShareBill(!shareBill)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: tokens.space.sm,
                    minHeight: MIN_TOUCH,
                    opacity: pressed ? 0.85 : 1,
                  })}
                  testID="pay-share-bill"
                >
                  <AppText style={{ flex: 1 }}>{t('cpay.shareBill')}</AppText>
                  <Chip
                    label={shareBill ? t('dine.on') : t('dine.off')}
                    tone={shareBill ? 'success' : 'neutral'}
                    icon={shareBill ? 'check' : 'close'}
                    testID="pay-share-bill-state"
                  />
                </Pressable>
                <SecondaryButton
                  label={t('cpay.split')}
                  loading={saving === 'more'}
                  disabled={!open || stopped}
                  onPress={() => void moreOptions()}
                  testID="pay-split"
                />
              </View>
            ) : null}
          </>
        )}
      </View>
    </BottomSheet>
  );
}
