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
  TextButton,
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
  const ready = reason !== null && (reason !== 'OTHER' || text.trim().length > 0);
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
    >
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('staffReason.title')}
        </AppText>
        <AppText color="textSecondary">{t('staffReason.why')}</AppText>
        <ChoiceChips
          choices={REASONS}
          value={reason}
          onChange={setReason}
          label={t('staffReason.title')}
          testID={`${testID}-chips`}
        />
        {reason === 'OTHER' ? (
          <FormField
            label={t('staffReason.otherText')}
            value={text}
            onChangeText={setText}
            maxLength={200}
            testID={`${testID}-text`}
          />
        ) : null}
        <PrimaryButton
          label={t('staffReason.use')}
          disabled={!ready}
          onPress={() =>
            reason && onDone({ reason, reasonText: reason === 'OTHER' ? text.trim() : null })
          }
          testID={`${testID}-done`}
        />
        <TextButton label={t('common.cancel')} onPress={onCancel} testID={`${testID}-cancel`} />
      </View>
    </BottomSheet>
  );
}
