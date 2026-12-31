/**
 * Why a day is marked by hand for someone who uses the Attendance app: the server asks for a
 * reason then (`markReasonRequired`, "A reason is required when the employee uses the Attendance
 * app"). Five chips (the server's `ManualMarkReason`), and a short text for Other (1–200).
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { ManualMarkReason } from '../../api/contracts';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FormField,
  PrimaryButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { useTheme } from '../../theme';

export interface MarkReason {
  reason: ManualMarkReason;
  reasonText: string | null;
}

const REASONS: readonly Choice<ManualMarkReason>[] = [
  { value: 'FORGOT_PHONE', label: t('staffReason.forgotPhone') },
  { value: 'PHONE_NOT_WORKING', label: t('staffReason.phoneNotWorking') },
  { value: 'NO_NETWORK', label: t('staffReason.noNetwork') },
  { value: 'BIOMETRIC_NOT_WORKING', label: t('staffReason.biometric') },
  { value: 'OTHER', label: t('staffReason.other') },
];

export function ReasonSheet({
  visible,
  onDone,
  onCancel,
  testID,
}: {
  visible: boolean;
  onDone: (reason: MarkReason) => void;
  onCancel: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [reason, setReason] = useState<ManualMarkReason | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) {
      setReason(null);
      setText('');
    }
  }, [visible]);
  const [problem, setProblem] = useState<'reason' | 'text' | null>(null);
  useEffect(() => {
    if (visible) setProblem(null);
  }, [visible]);

  function use() {
    if (reason === null) setProblem('reason');
    else if (reason === 'OTHER' && !text.trim()) setProblem('text');
    else onDone({ reason, reasonText: reason === 'OTHER' ? text.trim() : null });
  }
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
      title={t('staffReason.title')}
    >
      <View style={{ gap: tokens.space.sm }}>
        <AppText color="textSecondary">{t('staffReason.why')}</AppText>
        <ChoiceChips
          choices={REASONS}
          value={reason}
          onChange={(value) => {
            setProblem(null);
            setReason(value);
          }}
          label={t('staffReason.title')}
          testID={`${testID}-chips`}
        />
        {problem === 'reason' ? (
          <AppText
            variant="secondary"
            color="danger"
            accessibilityLiveRegion="polite"
            testID={`${testID}-problem`}
          >
            {t('staffReason.pick')}
          </AppText>
        ) : null}
        {reason === 'OTHER' ? (
          <FormField
            label={t('staffReason.otherText')}
            value={text}
            onChangeText={(value) => {
              setProblem(null);
              setText(value);
            }}
            maxLength={200}
            error={problem === 'text' ? t('staffReason.otherNeeded') : undefined}
            testID={`${testID}-text`}
          />
        ) : null}
        <PrimaryButton label={t('staffReason.use')} onPress={use} testID={`${testID}-done`} />
      </View>
    </BottomSheet>
  );
}
