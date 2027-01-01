/**
 * The two small sheets a draft salary line is changed through: one bonus or deduction (kind,
 * amount, an optional note), and this month's advance cut (the server's automatic amount, or an
 * amount set by hand; 0 takes nothing this month). Each sheet hands the typed values to the
 * screen, which sends the whole list to the server and shows the line it answers with. The Save
 * button is never dead: pressed with a bad amount it says what is wrong under the field. The
 * server's refusal ("The deductions are more than this employee's pay for the month") stays in
 * the sheet word for word.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { ManualItem, ManualItemKind } from '../../../api/staffPayCalls';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FormField,
  PrimaryButton,
  TextButton,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { rupees } from '../../../lib/money';
import { useTheme } from '../../../theme';
import { ActionFailed } from '../staffKit';
import { amountProblem, MAX_ITEM_NOTE, moneyOf } from './adjustments';

const KINDS: readonly Choice<ManualItemKind>[] = [
  { value: 'BONUS', label: t('staffAdjust.bonus') },
  { value: 'OTHER_DEDUCTION', label: t('staffAdjust.deduction') },
];

export interface ItemValues {
  kind: ManualItemKind;
  amount: number;
  note: string;
}

export function AdjustItemSheet({
  visible,
  item,
  busy,
  error,
  onSave,
  onRemove,
  onCancel,
  testID,
}: {
  visible: boolean;
  /** The item being changed; null = a new one. */
  item: ManualItem | null;
  busy: boolean;
  error: unknown;
  onSave: (values: ItemValues) => void;
  /** Only when changing an item. */
  onRemove?: () => void;
  onCancel: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [kind, setKind] = useState<ManualItemKind>('BONUS');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setKind(item?.kind ?? 'BONUS');
    setAmount(item ? String(item.amount) : '');
    setNote(item?.note ?? '');
    setProblem(null);
  }, [visible, item]);

  function save() {
    const found = amountProblem(amount);
    const value = moneyOf(amount);
    if (found || value == null) {
      setProblem(t(found ?? 'staffAdjust.amountBad'));
      return;
    }
    onSave({ kind, amount: value, note });
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      title={item ? t('staffAdjust.changeTitle') : t('staffAdjust.addTitle')}
      testID={testID}
    >
      <View style={{ gap: tokens.space.sm }}>
        <ChoiceChips
          choices={KINDS}
          value={kind}
          onChange={setKind}
          label={t('staffAdjust.kind')}
          layout="fill"
          testID={`${testID}-kind`}
        />
        <FormField
          label={t('staffAdvances.amount')}
          value={amount}
          onChangeText={(v) => {
            setAmount(v);
            setProblem(null);
          }}
          numeric="decimal"
          prefix={t('staffAdvances.rupee')}
          error={problem ?? undefined}
          testID={`${testID}-amount`}
        />
        <FormField
          label={t('staffAdjust.note')}
          value={note}
          onChangeText={setNote}
          maxLength={MAX_ITEM_NOTE}
          helper={t('staffAdjust.noteHelper')}
          testID={`${testID}-note`}
        />
        <ActionFailed error={error} testID={`${testID}-error`} />
        <PrimaryButton
          label={t('staffAdjust.save')}
          onPress={save}
          loading={busy}
          disabled={busy}
          testID={`${testID}-save`}
        />
        {item && onRemove ? (
          <TextButton
            label={t('staffAdjust.remove')}
            onPress={onRemove}
            disabled={busy}
            testID={`${testID}-remove`}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

type CutMode = 'AUTO' | 'SET';

const MODES: readonly Choice<CutMode>[] = [
  { value: 'AUTO', label: t('staffAdjust.cutAuto') },
  { value: 'SET', label: t('staffAdjust.cutSet') },
];

export function AdvanceCutSheet({
  visible,
  override,
  taken,
  busy,
  error,
  onSave,
  onCancel,
  testID,
}: {
  visible: boolean;
  /** The amount set by hand as the server holds it; null = automatic. */
  override: number | null;
  /** What the server takes back this month as the line stands (its ADVANCE deduction). */
  taken: number | null;
  busy: boolean;
  error: unknown;
  /** `null` = back to automatic. */
  onSave: (amount: number | null) => void;
  onCancel: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [mode, setMode] = useState<CutMode>('AUTO');
  const [amount, setAmount] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setMode(override != null ? 'SET' : 'AUTO');
    setAmount(override != null ? String(override) : taken != null ? String(taken) : '');
    setProblem(null);
  }, [visible, override, taken]);

  function save() {
    if (mode === 'AUTO') {
      onSave(null);
      return;
    }
    const found = amountProblem(amount, { allowZero: true });
    const value = moneyOf(amount);
    if (found || value == null) {
      setProblem(t(found ?? 'staffAdjust.amountBad'));
      return;
    }
    onSave(value);
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      title={t('staffAdjust.cutTitle')}
      testID={testID}
    >
      <View style={{ gap: tokens.space.sm }}>
        <AppText color="textSecondary" testID={`${testID}-now`}>
          {taken != null
            ? t('staffAdjust.cutNow', { amount: rupees(taken) })
            : t('staffAdjust.cutNowNone')}
        </AppText>
        <ChoiceChips
          choices={MODES}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setProblem(null);
          }}
          label={t('staffAdjust.cutTitle')}
          layout="fill"
          testID={`${testID}-mode`}
        />
        {mode === 'SET' ? (
          <FormField
            label={t('staffAdjust.cutAmount')}
            value={amount}
            onChangeText={(v) => {
              setAmount(v);
              setProblem(null);
            }}
            numeric="decimal"
            prefix={t('staffAdvances.rupee')}
            helper={t('staffAdjust.cutHelper')}
            error={problem ?? undefined}
            testID={`${testID}-amount`}
          />
        ) : (
          <AppText color="textSecondary">{t('staffAdjust.cutAutoHelper')}</AppText>
        )}
        <ActionFailed error={error} testID={`${testID}-error`} />
        <PrimaryButton
          label={t('staffAdjust.save')}
          onPress={save}
          loading={busy}
          disabled={busy}
          testID={`${testID}-save`}
        />
      </View>
    </BottomSheet>
  );
}
