/**
 * Delivery and other charges on the open bill or estimate (`PUT /cart/charges`, the web's charges
 * boxes under the bill's totals). GST on a charge follows what the shop last chose on the
 * computer; the bill comes back with the server's totals. An emptied box removes that charge.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { CartResponse } from '../../api/contracts';
import {
  AppText,
  BottomSheet,
  FieldRow,
  FormField,
  PrimaryButton,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import type { BillCharges } from './billController';
import { chargesFormOf, chargesFrom, type ChargesForm } from './sellView';

export interface ChargesSheetProps {
  visible: boolean;
  bill: Pick<CartResponse, 'deliveryCharge' | 'otherCharges'> | null;
  onClose: () => void;
  onSave: (charges: BillCharges) => Promise<void>;
  testID?: string;
}

export function ChargesSheet({
  visible,
  bill,
  onClose,
  onSave,
  testID = 'charges-sheet',
}: ChargesSheetProps) {
  const { tokens } = useTheme();
  const [form, setForm] = useState<ChargesForm>({ delivery: '', other: '' });
  const [saving, setSaving] = useState(false);
  const errors = useFormErrors<'delivery' | 'other'>();

  useEffect(() => {
    if (visible && bill) setForm(chargesFormOf(bill));
    errors.clearAll();
    // Filled when the sheet opens; the bill's later updates must not reset what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible || !bill) return null;
  const current = bill;

  function save() {
    const { charges, problems } = chargesFrom(current, form);
    const ok = errors.show({
      delivery: problems.delivery ? t('sellCharges.problem') : undefined,
      other: problems.other ? t('sellCharges.problem') : undefined,
    });
    if (!ok) return;
    if (!charges) {
      onClose();
      return;
    }
    setSaving(true);
    onSave(charges).finally(() => setSaving(false));
  }

  const set = (key: keyof ChargesForm) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value.replace(/[^0-9.]/g, '') }));

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('sellCharges.title')}
      testID={testID}
    >
      <View style={{ gap: tokens.space.md }}>
        <FieldRow shares={[1, 1]}>
          <FormField
            label={t('sellCharges.delivery')}
            value={form.delivery}
            onChangeText={errors.changing('delivery', set('delivery'))}
            numeric="decimal"
            prefix={t('payment.rupeeSign')}
            {...errors.field('delivery')}
            testID={`${testID}-delivery`}
          />
          <FormField
            label={t('sellCharges.other')}
            value={form.other}
            onChangeText={errors.changing('other', set('other'))}
            numeric="decimal"
            prefix={t('payment.rupeeSign')}
            {...errors.field('other')}
            testID={`${testID}-other`}
          />
        </FieldRow>
        <AppText variant="secondary" color="textSecondary">
          {t('sellCharges.helper')}
        </AppText>
        <PrimaryButton
          label={t('sellCharges.save')}
          onPress={save}
          loading={saving}
          testID={`${testID}-save`}
        />
      </View>
    </BottomSheet>
  );
}
