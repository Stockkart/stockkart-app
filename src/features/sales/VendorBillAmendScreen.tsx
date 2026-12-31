/**
 * Correct a purchase bill against the paper bill: delivery charge, other charges, bill discount
 * and round off, with the reason (`amendView.ts`). "Check the new total" asks the server what the
 * correction would change and shows each figure that moves; the button then saves it. Typing
 * again after a check drops the check, so what is saved is always what was shown.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { AmendVendorBillPreview, AmendVendorBillRequest } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  FieldRow,
  FormField,
  Notice,
  PrimaryButton,
  Screen,
  useFormErrors,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { TotalRow } from '../sell/SellScreen';
import {
  amendFormOf,
  amendRequestFrom,
  changedFigures,
  type AmendField,
  type AmendForm,
  type FigureKey,
} from './amendView';

const LABEL: Record<FigureKey, StringId> = {
  lineSubTotal: 'amend.lineSubTotal',
  shippingCharge: 'amend.shippingCharge',
  otherCharges: 'amend.otherCharges',
  overallDiscount: 'amend.overallDiscount',
  roundOff: 'amend.roundOff',
  chargesTax: 'amend.chargesTax',
  taxTotal: 'amend.taxTotal',
  invoiceTotal: 'amend.invoiceTotal',
};

export function VendorBillAmendScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { bill } = useRoute<RouteProp<RootParams, 'VendorBillAmend'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const [form, setForm] = useState<AmendForm>(() => amendFormOf(bill));
  const [checked, setChecked] = useState<{
    request: AmendVendorBillRequest;
    preview: AmendVendorBillPreview;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const errors = useFormErrors<AmendField | 'reason'>();
  const inFlight = useRef(false);

  function change(key: keyof AmendForm) {
    return (value: string) => {
      setChecked(null);
      setFailure(null);
      setForm((f) => ({
        ...f,
        [key]:
          key === 'reason'
            ? value
            : value.replace(key === 'roundOff' ? /[^0-9.-]/g : /[^0-9.]/g, ''),
      }));
    };
  }

  async function press() {
    if (inFlight.current) return;
    let request = checked?.request ?? null;
    if (!request) {
      const built = amendRequestFrom(bill, form);
      const amount = t('amend.amountProblem');
      const ok = errors.show({
        shippingCharge: built.problems.shippingCharge ? amount : undefined,
        otherCharges: built.problems.otherCharges ? amount : undefined,
        overallDiscount: built.problems.overallDiscount ? amount : undefined,
        roundOff: built.problems.roundOff ? amount : undefined,
        reason: built.problems.reason
          ? t('amend.reasonMissing')
          : built.problems.nothing
          ? t('amend.nothing')
          : undefined,
      });
      if (!ok || !built.request) return;
      request = built.request;
    }
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      if (checked) {
        await client.amendVendorBill(bill.id, request);
        navigation.goBack();
      } else {
        const preview = await client.previewVendorBillAmend(bill.id, request);
        setChecked({ request, preview });
      }
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const figures = checked ? changedFigures(checked.preview) : [];
  const money = (field: AmendField, signed = false) => (
    <FormField
      label={t(LABEL[field])}
      value={form[field]}
      onChangeText={errors.changing(field, change(field))}
      numeric={signed ? undefined : 'decimal'}
      keyboardType={signed ? 'numbers-and-punctuation' : undefined}
      prefix={t('payment.rupeeSign')}
      {...errors.field(field)}
      testID={`amend-${field}`}
    />
  );

  return (
    <Screen
      title={t('amend.title')}
      onBack={() => navigation.goBack()}
      backTestID="amend-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="amend"
      footer={
        <PrimaryButton
          label={checked ? t('amend.save') : t('amend.check')}
          onPress={() => void press()}
          loading={busy}
          testID="amend-submit"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="amend-error"
          />
        ) : null}
        <AppText color="textSecondary">{t('amend.intro')}</AppText>
        <FieldRow shares={[1, 1]}>
          {money('shippingCharge')}
          {money('otherCharges')}
        </FieldRow>
        <FieldRow shares={[1, 1]}>
          {money('overallDiscount')}
          {money('roundOff', true)}
        </FieldRow>
        <FormField
          label={t('amend.reason')}
          value={form.reason}
          onChangeText={errors.changing('reason', change('reason'))}
          autoCapitalize="sentences"
          {...errors.field('reason')}
          testID="amend-reason"
        />
        {checked ? (
          <Card testID="amend-preview">
            <AppText variant="heading" accessibilityRole="header">
              {t('amend.changes')}
            </AppText>
            {figures.map((row) => (
              <View key={row.key} testID={`amend-figure-${row.key}`}>
                <TotalRow
                  label={t(LABEL[row.key])}
                  value={rupees(row.after)}
                  strong={row.key === 'invoiceTotal'}
                />
                <AppText variant="secondary" color="textSecondary" align="right">
                  {t('amend.was', { amount: rupees(row.before) })}
                </AppText>
              </View>
            ))}
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
