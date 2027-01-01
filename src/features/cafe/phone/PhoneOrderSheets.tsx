/**
 * The smaller sheets of a guest's phone order (the dialogs of web `pages/CafeOrdersPage.tsx`):
 * Reject (an optional reason, and a warning when money was paid), Hand back money (how and how
 * much, starting at what the shop owes) and Edit (quantities with steppers; 0 removes an item; a
 * line's kitchen note goes back as it was, as on the computer). Each does its own call, one in
 * flight, shows the server's refusal word for word and answers with the server's order.
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { CafePaymentMode, CafeTableOrder } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FormField,
  Notice,
  PrimaryButton,
  QuantityStepper,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { parseAmount, rupees } from '../../../lib/money';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { editedLines, handBackText, lineLabel, stepQuantity } from './phoneOrderView';

const MODES: readonly Choice<CafePaymentMode>[] = [
  { value: 'CASH', label: t('cafePhone.modeCash') },
  { value: 'UPI', label: t('cafePhone.modeUpi') },
  { value: 'CARD', label: t('cafePhone.modeCard') },
  { value: 'BANK', label: t('cafePhone.modeBank') },
];

interface SheetProps {
  order: CafeTableOrder;
  /** The write went through; the server's order after it. */
  onSaved: (order: CafeTableOrder) => void;
  onClose: () => void;
}

/** One call at a time, with the server's refusal kept for the sheet. */
function useSave(onSaved: (order: CafeTableOrder) => void) {
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  async function run(call: () => Promise<CafeTableOrder>) {
    if (saving) return;
    setFailure(null);
    setSaving(true);
    try {
      onSaved(await call());
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }
  return { saving, failure: failure ? errorText(failure) : null, run };
}

export function RejectSheet({
  order,
  initialReason = '',
  onSaved,
  onClose,
}: SheetProps & { initialReason?: string }) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [reason, setReason] = useState(initialReason);
  const { saving, failure, run } = useSave(onSaved);
  const id = `phone-order-${order.id}-reject`;
  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafePhone.rejectTitle', { number: order.orderNo })}
      testID={id}
    >
      <View style={{ gap: tokens.space.md }}>
        {(order.paid ?? 0) > 0 ? (
          <Notice
            tone="warning"
            title={t('cafePhone.rejectPaid', { amount: rupees(order.paid) })}
            testID={`${id}-paid`}
          />
        ) : null}
        <FormField
          label={t('cafePhone.rejectReason')}
          value={reason}
          onChangeText={setReason}
          testID={`${id}-reason`}
        />
        {failure ? (
          <Notice tone="danger" title={failure.title} line={failure.line} testID={`${id}-error`} />
        ) : null}
        <PrimaryButton
          label={t('cafePhone.rejectOrder')}
          onPress={() => void run(() => client.rejectTableOrder(order.id, reason.trim()))}
          loading={saving}
          testID={`${id}-save`}
        />
      </View>
    </BottomSheet>
  );
}

export function HandBackSheet({ order, onSaved, onClose }: SheetProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [mode, setMode] = useState<CafePaymentMode>('CASH');
  const [amount, setAmount] = useState(handBackText(order));
  const [problem, setProblem] = useState(false);
  const { saving, failure, run } = useSave(onSaved);
  const id = `phone-order-${order.id}-refund`;

  function save() {
    const value = parseAmount(amount);
    if (value == null || !(value > 0)) {
      setProblem(true);
      return;
    }
    void run(() => client.refundTableOrder(order.id, { mode, amount: value }));
  }

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafePhone.handBack')}
      testID={id}
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary">
          {t('cafePhone.totalPaid', { total: rupees(order.amount), paid: rupees(order.paid) })}
        </AppText>
        <ChoiceChips
          choices={MODES}
          value={mode}
          onChange={setMode}
          label={t('cafePhone.how')}
          testID={`${id}-mode`}
        />
        <FormField
          label={t('cafePhone.amount')}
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
        {failure ? (
          <Notice tone="danger" title={failure.title} line={failure.line} testID={`${id}-error`} />
        ) : null}
        <PrimaryButton
          label={t('cafePhone.saveHandBack')}
          onPress={save}
          loading={saving}
          testID={`${id}-save`}
        />
      </View>
    </BottomSheet>
  );
}

export function EditSheet({ order, onSaved, onClose }: SheetProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [quantities, setQuantities] = useState<number[]>(() => order.lines.map((l) => l.quantity));
  const [noneLeft, setNoneLeft] = useState(false);
  const { saving, failure, run } = useSave(onSaved);
  const id = `phone-order-${order.id}-edit`;

  function step(index: number, by: 1 | -1) {
    setNoneLeft(false);
    setQuantities((q) => q.map((n, i) => (i === index ? stepQuantity(n, by) : n)));
  }

  function save() {
    const lines = editedLines(order, quantities);
    if (!lines) {
      setNoneLeft(true);
      return;
    }
    void run(() => client.editTableOrder(order.id, lines));
  }

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafePhone.editTitle', { number: order.orderNo })}
      testID={id}
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary">
          {t('cafePhone.editHint')}
        </AppText>
        {order.lines.map((line, i) => (
          <View
            key={`${line.sellableRef}:${i}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText color={quantities[i] === 0 ? 'textSecondary' : 'textPrimary'}>
                {lineLabel(line)}
              </AppText>
              {line.note ? (
                <AppText variant="secondary" color="textSecondary">
                  {t('cafePhone.note', { note: line.note })}
                </AppText>
              ) : null}
              {quantities[i] === 0 ? (
                <AppText variant="secondary" color="textSecondary" testID={`${id}-removed-${i}`}>
                  {t('cafePhone.removed')}
                </AppText>
              ) : null}
            </View>
            <QuantityStepper
              quantity={quantities[i] ?? 0}
              onMinus={() => step(i, -1)}
              onPlus={() => step(i, 1)}
              minusLabel={t('cafePhone.fewer', { name: line.name })}
              plusLabel={t('cafePhone.more', { name: line.name })}
              testID={`${id}-qty-${i}`}
            />
          </View>
        ))}
        {noneLeft ? (
          <Notice tone="warning" title={t('cafePhone.rejectInstead')} testID={`${id}-none`} />
        ) : null}
        {failure ? (
          <Notice tone="danger" title={failure.title} line={failure.line} testID={`${id}-error`} />
        ) : null}
        <PrimaryButton
          label={t('cafePhone.saveChanges')}
          onPress={save}
          loading={saving}
          testID={`${id}-save`}
        />
      </View>
    </BottomSheet>
  );
}
