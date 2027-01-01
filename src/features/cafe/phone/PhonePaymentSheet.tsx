/**
 * Add payment on a guest's phone order (web `ui/PaymentDialog.tsx`): one way of paying, or cash
 * plus ONE other way, saved together. A single payment starts with what the order still owes.
 * For cash, "Customer paid" is optional: the cashier types what was handed over and the server
 * works out the change (`POST /cart/cash-change`, asked a moment after typing stops). No sum
 * happens here; what the server refuses (cash above what is due, a handed amount below the cash)
 * is shown in its own words. One request in flight.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { CafeTableOrder } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FormField,
  Notice,
  PrimaryButton,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { parseAmount, rupees } from '../../../lib/money';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import {
  balanceText,
  cashLeg,
  dueText,
  modeText,
  paymentRequest,
  type OtherMode,
  type PayHow,
  type PaymentField,
} from './phoneOrderView';

const HOW: readonly Choice<PayHow>[] = [
  { value: 'CASH', label: t('cafePhone.modeCash') },
  { value: 'UPI', label: t('cafePhone.modeUpi') },
  { value: 'CARD', label: t('cafePhone.modeCard') },
  { value: 'BANK', label: t('cafePhone.modeBank') },
  { value: 'SPLIT', label: t('cafePhone.cashPlusOther') },
];

const OTHER: readonly Choice<OtherMode>[] = [
  { value: 'UPI', label: t('cafePhone.modeUpi') },
  { value: 'CARD', label: t('cafePhone.modeCard') },
  { value: 'BANK', label: t('cafePhone.modeBankShort') },
];

/** Long enough that typing 1550 asks once, short enough to feel live (the web's 300 ms). */
const CHANGE_DELAY_MS = 300;

type Change =
  | { key: string; kind: 'answer'; amount: number | null }
  | { key: string; kind: 'refused'; text: string };

export interface PhonePaymentSheetProps {
  order: CafeTableOrder;
  /** The payment was saved; the server's order after it. */
  onSaved: (order: CafeTableOrder) => void;
  onClose: () => void;
}

export function PhonePaymentSheet({ order, onSaved, onClose }: PhonePaymentSheetProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const due = dueText(order);
  const [how, setHow] = useState<PayHow>('CASH');
  const [amount, setAmount] = useState(due);
  const [cash, setCash] = useState('');
  const [otherMode, setOtherMode] = useState<OtherMode>('UPI');
  const [other, setOther] = useState('');
  const [handed, setHanded] = useState('');
  const [problems, setProblems] = useState<Partial<Record<PaymentField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [change, setChange] = useState<Change | null>(null);

  const form = { how, amount, cash, otherMode, other, handed };
  const cashDue = cashLeg(form);
  const received = handed.trim() === '' ? null : parseAmount(handed);
  const changeKey =
    cashDue != null && cashDue > 0 && received != null ? `${cashDue}:${received}` : '';

  // What was typed for the cash belongs to the cash on screen: clear it when that changes.
  useEffect(() => {
    setHanded('');
  }, [how, cashDue]);

  useEffect(() => {
    if (!changeKey || cashDue == null || received == null) return undefined;
    let stale = false;
    const timer = setTimeout(() => {
      client.cafeCashChange(cashDue, received).then(
        (answer) => {
          if (!stale) {
            setChange({ key: changeKey, kind: 'answer', amount: answer?.changeReturned ?? null });
          }
        },
        (error: unknown) => {
          if (!stale) setChange({ key: changeKey, kind: 'refused', text: errorText(error).title });
        },
      );
    }, CHANGE_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `changeKey` stands for the cash and the handed amount it was built from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeKey, client]);

  const shownChange = change && change.key === changeKey ? change : null;
  const typing = <K extends PaymentField>(field: K, set: (value: string) => void) => {
    return (value: string) => {
      set(value);
      setProblems((p) => (p[field] ? { ...p, [field]: undefined } : p));
    };
  };

  function pick(next: PayHow) {
    setHow(next);
    setProblems({});
    // A single payment starts with what is due; a split starts empty, as on the computer.
    if (next === 'SPLIT') {
      setCash('');
      setOther('');
    } else {
      setAmount(due);
    }
  }

  async function save() {
    if (saving) return;
    setFailure(null);
    const built = paymentRequest(form);
    if ('problems' in built) {
      setProblems(built.problems);
      return;
    }
    setSaving(true);
    try {
      onSaved(await client.payTableOrder(order.id, built.request));
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const showHanded = cashDue != null && cashDue > 0;
  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafePhone.addPayment')}
      testID={`phone-order-${order.id}-pay`}
    >
      <View style={{ gap: tokens.space.md }}>
        <View>
          <AppText variant="heading" testID={`phone-order-${order.id}-pay-due`}>
            {balanceText(order)}
          </AppText>
          <AppText variant="secondary" color="textSecondary">
            {t('cafePhone.totalPaid', { total: rupees(order.amount), paid: rupees(order.paid) })}
          </AppText>
        </View>
        <ChoiceChips
          choices={HOW}
          value={how}
          onChange={pick}
          label={t('cafePhone.how')}
          testID={`phone-order-${order.id}-pay-how`}
        />
        {how === 'SPLIT' ? (
          <>
            <FormField
              label={t('cafePhone.cashAmount')}
              value={cash}
              onChangeText={typing('cash', setCash)}
              numeric="decimal"
              prefix="₹"
              error={problems.cash}
              testID={`phone-order-${order.id}-pay-cash`}
            />
            <ChoiceChips
              choices={OTHER}
              value={otherMode}
              onChange={setOtherMode}
              label={t('cafePhone.otherWay')}
              layout="fill"
              testID={`phone-order-${order.id}-pay-other-mode`}
            />
            <FormField
              label={t('cafePhone.modeAmount', { mode: modeText(otherMode) })}
              value={other}
              onChangeText={typing('other', setOther)}
              numeric="decimal"
              prefix="₹"
              error={problems.other}
              testID={`phone-order-${order.id}-pay-other`}
            />
          </>
        ) : (
          <FormField
            label={t('cafePhone.amount')}
            value={amount}
            onChangeText={typing('amount', setAmount)}
            numeric="decimal"
            prefix="₹"
            error={problems.amount}
            testID={`phone-order-${order.id}-pay-amount`}
          />
        )}
        {showHanded ? (
          <View style={{ gap: tokens.space.xs }}>
            <FormField
              label={t('cafePhone.customerPaid')}
              value={handed}
              onChangeText={typing('handed', setHanded)}
              numeric="decimal"
              prefix="₹"
              helper={t('cafePhone.customerPaidHelper', { amount: rupees(cashDue) })}
              error={
                problems.handed ?? (shownChange?.kind === 'refused' ? shownChange.text : undefined)
              }
              testID={`phone-order-${order.id}-pay-handed`}
            />
            {changeKey && shownChange?.kind !== 'refused' && !problems.handed ? (
              <AppText variant="heading" testID={`phone-order-${order.id}-pay-change`}>
                {t('cafePhone.amountRefund', {
                  amount:
                    shownChange?.kind === 'answer' && shownChange.amount != null
                      ? rupees(shownChange.amount)
                      : t('cafePhone.working'),
                })}
              </AppText>
            ) : null}
          </View>
        ) : null}
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID={`phone-order-${order.id}-pay-error`}
          />
        ) : null}
        <PrimaryButton
          label={t('cafePhone.savePayment')}
          onPress={() => void save()}
          loading={saving}
          testID={`phone-order-${order.id}-pay-save`}
        />
      </View>
    </BottomSheet>
  );
}
