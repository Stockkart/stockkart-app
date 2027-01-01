/**
 * One order a guest placed from their phone (web `plugins/cafe/src/ui/PhoneOrderBlock.tsx` and the
 * actions of `pages/CafeOrdersPage.tsx`): when, what, its Bill line and every action the desktop
 * has, in the desktop's words. A claimed payment is checked right in the block. Does its own
 * calls and sheets, one write in flight; `onChanged` runs after every write so the parent reads
 * again.
 *
 * Paper: the desktop prints; the phone shares. After "Accept & KOT" the order's tickets (and its
 * own bill when it was paid in full) are ONE PDF from `POST …/print`, opened in the share sheet.
 * When that PDF could not be fetched the order stays marked for this run of the app and the block
 * offers "Share ticket again", which asks for the paper unstamped: the kitchen got nothing yet.
 * "Reprint KOT" asks for it stamped.
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { CafePaymentMode, CafeTableOrder } from '../../../api/cafeContracts';
import type { CafeOrderPrintOptions } from '../../../api/cafeOrderContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  Chip,
  ChoiceChips,
  FormField,
  Icon,
  Notice,
  OptionSheet,
  PrimaryButton,
  SecondaryButton,
  TextButton,
  type Choice,
  type ChipTone,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { isUnauthorizedDownload } from '../../../lib/invoiceFiles';
import { rupees } from '../../../lib/money';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { useSharePdf } from '../../sales/useSharePdf';
import { EditSheet, HandBackSheet, RejectSheet } from './PhoneOrderSheets';
import { PhonePaymentSheet } from './PhonePaymentSheet';
import {
  badgesOf,
  billLine,
  buttonsOf,
  confirmRequest,
  dueText,
  editedText,
  extrasText,
  headText,
  hintsOf,
  isClaim,
  lineText,
  paperAfterFailure,
  paperAfterSend,
  stateOf,
  stateWord,
  tableWord,
  type OrderAction,
  type OrderButton,
  type StateWord,
} from './phoneOrderView';
import { unsharedPaper, useUnsharedPaper } from './unsharedPaper';

export interface PhoneOrderBlockProps {
  order: CafeTableOrder;
  /** Its food is on the guest's shared bill, shown below it: the block is one short line. */
  onSharedBill?: boolean;
  /** The other guests at the table it could move to (empty: no Move). */
  others?: ReadonlyArray<{ groupId: string; label: string }>;
  /** Another write on the screen is in flight: buttons are off. */
  busy?: boolean;
  onChanged: () => void;
}

/** Check payment → Not received: the reason the Reject sheet starts with. */
const NOT_RECEIVED = t('cafePhone.notReceivedReason');

/** The ways a guest pays from their phone first: UPI is the usual one. */
const CHECK_MODES: readonly Choice<CafePaymentMode>[] = [
  { value: 'UPI', label: t('cafePhone.modeUpi') },
  { value: 'CASH', label: t('cafePhone.modeCash') },
  { value: 'CARD', label: t('cafePhone.modeCard') },
  { value: 'BANK', label: t('cafePhone.modeBankShort') },
];

const STATE_TONE: Record<StateWord, ChipTone> = {
  rejected: 'danger',
  unfinished: 'warning',
  served: 'success',
  inKitchen: 'neutral',
  checkPayment: 'warning',
  notPaid: 'warning',
  waiting: 'warning',
};

type Sheet = 'pay' | 'refund' | 'edit' | 'reject' | 'more' | 'move' | null;
type Said = { tone: 'success' | 'danger'; text: string };

export function PhoneOrderBlock({
  order,
  onSharedBill = false,
  others = [],
  busy = false,
  onChanged,
}: PhoneOrderBlockProps) {
  const { client, invoices, session } = useServices();
  const { tokens } = useTheme();
  const billShare = useSharePdf();
  const pending = useUnsharedPaper(order.id);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [working, setWorking] = useState<OrderAction | 'confirm' | null>(null);
  const [said, setSaid] = useState<Said[]>([]);
  const id = `phone-order-${order.id}`;
  const off = busy || working !== null || billShare.sharing;

  const { short, buttons, more } = buttonsOf(order, {
    printPending: pending !== undefined,
    onSharedBill,
    canMove: others.length > 0,
  });

  const failed = (error: unknown): Said => {
    void actionRefused();
    return { tone: 'danger', text: errorText(error).title };
  };

  /** Shares the order's paper; a PDF that could not be fetched leaves "Share ticket again". */
  async function share(options: CafeOrderPrintOptions, done: Said[]): Promise<Said[]> {
    try {
      await invoices.sharePdf(
        client.tableOrderPrintPdf(order.id, options),
        `Order-${order.orderNo}.pdf`,
      );
      unsharedPaper.clear(order.id);
      return done;
    } catch (error) {
      if (isUnauthorizedDownload(error)) {
        session.sessionEnded();
        return [];
      }
      unsharedPaper.mark(order.id, paperAfterFailure(options));
      void actionRefused();
      return [
        {
          tone: 'danger',
          text: t('cafePhone.notShared', {
            number: order.orderNo,
            reason: errorText(error).title,
          }),
        },
      ];
    }
  }

  async function sendToKitchen(): Promise<Said[]> {
    const result = await client.sendTableOrderToKitchen(order.id);
    onChanged();
    // One message for every send: "T5 sent to kitchen".
    const done: Said[] = [
      { tone: 'success', text: t('cafePhone.sentToKitchen', { table: tableWord(order) }) },
    ];
    const paper = paperAfterSend(order, result, unsharedPaper.get(order.id));
    const out = paper ? await share(paper, done) : done;
    return result.billError
      ? [
          ...out,
          {
            tone: 'danger',
            text: t('cafePhone.billError', { number: order.orderNo, reason: result.billError }),
          },
        ]
      : out;
  }

  /** One write at a time; what it says replaces what the block said before. */
  async function run(action: OrderAction | 'confirm', work: () => Promise<Said[]>) {
    if (off) return;
    setWorking(action);
    setSaid([]);
    try {
      setSaid(await work());
    } catch (error) {
      setSaid([failed(error)]);
    } finally {
      setWorking(null);
    }
  }

  const success = (text: string): Said[] => [{ tone: 'success', text }];

  function act(action: OrderAction) {
    setSheet(null);
    switch (action) {
      case 'kot':
        void run('kot', sendToKitchen);
        break;
      case 'print':
        void run('print', () => share(unsharedPaper.get(order.id) ?? {}, []));
        break;
      case 'reprintKot':
        void run('reprintKot', () => share({ bill: false, reprint: true }, []));
        break;
      case 'reprintBill':
        if (order.purchaseId) {
          const purchaseId = order.purchaseId;
          setSaid([]);
          void billShare.share(
            (printer) => client.invoicePdf(purchaseId, printer),
            order.invoiceNo || String(order.orderNo),
            'Invoice',
          );
        }
        break;
      case 'delivered':
        void run('delivered', async () => {
          await client.setTableOrderServed(order.id, true);
          onChanged();
          return success(t('cafePhone.servedDone', { table: tableWord(order) }));
        });
        break;
      case 'undo':
        void run('undo', async () => {
          await client.setTableOrderServed(order.id, false);
          onChanged();
          return success(t('cafePhone.notServedDone', { table: tableWord(order) }));
        });
        break;
      case 'notReceived':
        setRejectReason(NOT_RECEIVED);
        setSheet('reject');
        break;
      case 'reject':
        setRejectReason('');
        setSheet('reject');
        break;
      default:
        setSheet(action);
    }
  }

  /** A sheet saved: close it, say so, and let the parent read again. */
  function saved(text: string) {
    setSheet(null);
    setSaid(success(text));
    onChanged();
  }

  const messages = (
    <>
      {said.map((line, i) => (
        <Notice
          key={`${i}:${line.text}`}
          tone={line.tone}
          title={line.text}
          testID={`${id}-said-${i}`}
        />
      ))}
      {billShare.failure ? (
        <Notice
          tone="danger"
          title={errorText(billShare.failure).title}
          testID={`${id}-bill-error`}
        />
      ) : null}
    </>
  );

  /** Solid and outlined buttons take the card's width; Edit is a text button beside More. */
  const button = (b: OrderButton) => {
    const props = {
      label: b.label,
      onPress: () => act(b.action),
      loading: working === b.action,
      disabled: off && working !== b.action,
      testID: `${id}-${b.action}`,
    };
    return b.solid ? (
      <PrimaryButton key={b.action} {...props} />
    ) : (
      <SecondaryButton key={b.action} {...props} />
    );
  };

  const moreButton = more.length ? (
    <TextButton
      label={t('cafePhone.moreActions')}
      accessibilityLabel={t('cafePhone.moreFor', { number: order.orderNo })}
      onPress={() => setSheet('more')}
      disabled={off}
      testID={`${id}-more`}
    />
  ) : null;

  const state = stateOf(order);
  const head = (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: tokens.space.sm,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          flexShrink: 1,
          minWidth: 0,
        }}
      >
        <Icon name="phone" size={18} color="textSecondary" />
        <AppText style={{ flexShrink: 1 }} testID={`${id}-head`}>
          {headText(order)}
        </AppText>
      </View>
      <Chip label={stateWord(order)} tone={STATE_TONE[state]} testID={`${id}-state`} />
    </View>
  );

  const sheets = (
    <>
      <OptionSheet
        visible={sheet === 'more'}
        title={t('cafePhone.moreFor', { number: order.orderNo })}
        options={more.map((m) => ({ value: m.action, label: m.label }))}
        value={null}
        onPick={(value) => act(value as OrderAction)}
        onCancel={() => setSheet(null)}
        testID={`${id}-more-sheet`}
      />
      <OptionSheet
        visible={sheet === 'move'}
        title={t('cafePhone.moveTitle', { number: order.orderNo })}
        options={others.map((g) => ({ value: g.groupId, label: g.label }))}
        value={null}
        onPick={(groupId) => {
          setSheet(null);
          void run('move', async () => {
            await client.moveTableOrder(order.id, groupId);
            onChanged();
            return success(t('cafePhone.moved'));
          });
        }}
        onCancel={() => setSheet(null)}
        testID={`${id}-move-sheet`}
      />
      {sheet === 'pay' ? (
        <PhonePaymentSheet
          order={order}
          onSaved={() => saved(t('cafePhone.paymentSaved'))}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'refund' ? (
        <HandBackSheet
          order={order}
          onSaved={() => saved(t('cafePhone.refundSaved'))}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'reject' ? (
        <RejectSheet
          order={order}
          initialReason={rejectReason}
          onSaved={() => saved(t('cafePhone.rejected'))}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'edit' ? (
        <EditSheet
          order={order}
          onSaved={(after) => saved(editedText(after))}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );

  // Already on the shared bill: its lines are there; only its tickets are left to it.
  if (short) {
    return (
      <Card testID={id}>
        <View style={{ gap: tokens.space.sm }}>
          {head}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: tokens.space.sm,
            }}
          >
            <AppText variant="secondary" color="textSecondary" style={{ flexShrink: 1 }}>
              {t('cafePhone.onBillBelow')}
            </AppText>
            <View>{moreButton}</View>
          </View>
          {buttons.map(button)}
          {messages}
        </View>
        {sheets}
      </Card>
    );
  }

  const badges = badgesOf(order);
  const bill = billLine(order);
  /** "Bill: " in grey before the line's own words. */
  const billLabel = `${t('cafePhone.billLabel')} `;
  const edit = buttons.find((b) => b.action === 'edit');
  const wide = buttons.filter((b) => b.action !== 'edit');
  return (
    <Card testID={id}>
      <View style={{ gap: tokens.space.sm }}>
        {head}
        {badges.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.xs }}>
            {badges.map((badge) => (
              <Chip
                key={`${badge.id}:${badge.label}`}
                label={badge.label}
                tone={badge.id === 'takeAway' ? 'warning' : 'neutral'}
                outlined={badge.id === 'hold'}
                testID={`${id}-badge-${badge.id}`}
              />
            ))}
          </View>
        ) : null}

        <View accessibilityLabel={t('cafePhone.items')} testID={`${id}-lines`}>
          {order.lines.map((line, i) => {
            const extras = extrasText(line);
            return (
              <View
                key={`${line.sellableRef}:${i}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: tokens.space.sm,
                  paddingVertical: tokens.space.xs,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText>{lineText(line)}</AppText>
                  {extras ? (
                    <AppText variant="secondary" color="textSecondary">
                      {extras}
                    </AppText>
                  ) : null}
                </View>
                <AppText>{rupees(line.lineTotal)}</AppText>
              </View>
            );
          })}
        </View>

        <View>
          <AppText testID={`${id}-bill`}>
            <AppText color="textSecondary">{billLabel}</AppText>
            <AppText
              color={
                bill.tone === 'needs' ? 'warning' : bill.tone === 'paid' ? 'success' : 'textPrimary'
              }
            >
              {bill.text}
            </AppText>
          </AppText>
          {bill.paidHow ? (
            <AppText variant="secondary" color="textSecondary" testID={`${id}-paid-how`}>
              {bill.paidHow}
            </AppText>
          ) : null}
          {hintsOf(order).map((hint) =>
            hint.warning ? null : (
              <AppText
                key={hint.id}
                variant="secondary"
                color="textSecondary"
                testID={`${id}-hint-${hint.id}`}
              >
                {hint.text}
              </AppText>
            ),
          )}
        </View>
        {hintsOf(order)
          .filter((hint) => hint.warning)
          .map((hint) => (
            <Notice
              key={hint.id}
              tone="warning"
              title={hint.text}
              testID={`${id}-hint-${hint.id}`}
            />
          ))}

        {isClaim(order) ? (
          <CheckPayment
            order={order}
            off={off}
            confirming={working === 'confirm'}
            onConfirm={(mode, amount) => {
              const request = confirmRequest(mode, amount);
              if (!request) return false;
              void run('confirm', async () => {
                await client.payTableOrder(order.id, request);
                onChanged();
                return success(t('cafePhone.paymentConfirmed'));
              });
              return true;
            }}
            onNotReceived={() => act('notReceived')}
          />
        ) : null}

        {wide.map(button)}
        {edit || moreButton ? (
          <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
            {edit ? (
              <View style={{ flex: 1 }}>
                <TextButton
                  label={edit.label}
                  icon="edit"
                  onPress={() => act('edit')}
                  disabled={off}
                  testID={`${id}-edit`}
                />
              </View>
            ) : null}
            {moreButton ? <View style={{ flex: 1 }}>{moreButton}</View> : null}
          </View>
        ) : null}
        {messages}
      </View>
      {sheets}
    </Card>
  );
}

interface CheckPaymentProps {
  order: CafeTableOrder;
  off: boolean;
  confirming: boolean;
  /** False when the amount is not one: the field says so. */
  onConfirm: (mode: CafePaymentMode, amount: string) => boolean;
  onNotReceived: () => void;
}

/**
 * Check payment: the guest says they paid; the cashier looks at the shop's UPI app or the cash
 * drawer and confirms how and how much, as Add payment would save it, or says it did not come.
 */
function CheckPayment({ order, off, confirming, onConfirm, onNotReceived }: CheckPaymentProps) {
  const { tokens } = useTheme();
  const [mode, setMode] = useState<CafePaymentMode>('UPI');
  const [amount, setAmount] = useState(dueText(order));
  const [problem, setProblem] = useState(false);
  const id = `phone-order-${order.id}-check`;
  const typed = confirmRequest(mode, amount)?.legs[0]?.amount ?? 0;
  return (
    <View
      accessibilityLabel={t('cafePhone.checkFor', { number: order.orderNo })}
      style={{
        gap: tokens.space.sm,
        padding: tokens.space.md,
        borderRadius: tokens.radius.field,
        backgroundColor: tokens.color.bgSurface,
      }}
      testID={id}
    >
      <AppText testID={`${id}-question`}>
        {t('cafePhone.didItCome', { amount: rupees(typed) })}
      </AppText>
      <ChoiceChips
        choices={CHECK_MODES}
        value={mode}
        onChange={setMode}
        label={t('cafePhone.howPaid')}
        testID={`${id}-mode`}
      />
      <FormField
        label={t('cafePhone.amountReceived')}
        value={amount}
        onChangeText={(text) => {
          setAmount(text);
          setProblem(false);
        }}
        numeric="decimal"
        prefix="₹"
        error={problem ? t('cafePhone.amountProblem') : undefined}
        testID={`${id}-amount`}
      />
      <PrimaryButton
        label={t('cafePhone.confirm')}
        onPress={() => setProblem(!onConfirm(mode, amount))}
        loading={confirming}
        disabled={off && !confirming}
        testID={`${id}-confirm`}
      />
      <SecondaryButton
        label={t('cafePhone.notReceived')}
        onPress={onNotReceived}
        disabled={off}
        testID={`${id}-not-received`}
      />
    </View>
  );
}
