/**
 * How one person is paid (the web's "Paid by" on the employee form): cash, bank transfer (account
 * number and IFSC) or UPI (the UPI ID). Only the chosen way's details are kept. For a login that
 * sees salaries; saving needs ADD_EDIT_EMPLOYEES too (without it the details are shown, not
 * changed). The save changes only these fields of the record.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { HrPaymentMethod } from '../../../api/contracts';
import {
  AppText,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import {
  methodLabel,
  paymentLine,
  paymentOf,
  paymentPatch,
  paymentProblems,
  type PaymentValues,
} from './payment';
import { PersonTopic, usePerson } from './personKit';

const METHODS: readonly HrPaymentMethod[] = ['CASH', 'BANK', 'UPI'];

export function StaffPersonBankScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonBank'>>();
  const { tokens } = useTheme();
  const person = usePerson(route.params.id);
  const form = useFormErrors<'account' | 'ifsc' | 'upi'>();
  const [values, setValues] = useState<PaymentValues | null>(null);
  const employee = person.employee;

  useEffect(() => {
    if (employee && !values) setValues(paymentOf(employee));
  }, [employee, values]);

  const set = (field: 'account' | 'ifsc' | 'upi') =>
    form.changing(field, (text: string) => setValues((v) => (v ? { ...v, [field]: text } : v)));

  async function save() {
    if (!values || person.saving) return;
    if (!form.show(paymentProblems(values))) return;
    if (await person.save(paymentPatch(values))) navigation.goBack();
  }

  const choices: readonly Choice<HrPaymentMethod>[] = METHODS.map((value) => ({
    value,
    label: methodLabel(value),
  }));

  return (
    <PersonTopic
      title={t('staffPersonBank.title')}
      testID="person-bank"
      person={person}
      scrollRef={form.scrollRef}
      allowed={(gate) => gate.can('VIEW_SALARIES')}
      footer={(e, gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && !e.payHidden ? (
          <PrimaryButton
            label={t('staffPersonBank.save')}
            onPress={() => void save()}
            loading={person.saving}
            disabled={person.saving}
            testID="person-bank-save"
          />
        ) : null
      }
    >
      {(e, gate) =>
        !gate.can('ADD_EDIT_EMPLOYEES') || e.payHidden || !values ? (
          <ListCard testID="person-bank-shown">
            <ListRow icon="bank" label={paymentLine(e)} last testID="person-bank-line" />
          </ListCard>
        ) : (
          <View style={{ gap: tokens.space.sm }}>
            <ChoiceChips
              choices={choices}
              value={values.method}
              onChange={(method) => {
                form.clearAll();
                setValues({ ...values, method });
              }}
              layout="fill"
              label={t('staffPersonBank.paidBy')}
              testID="person-bank-method"
            />
            {values.method === 'BANK' ? (
              <>
                <FormField
                  label={t('staffPersonBank.account')}
                  value={values.account}
                  onChangeText={set('account')}
                  numeric="whole"
                  maxLength={18}
                  autoComplete="off"
                  {...form.field('account')}
                  testID="person-bank-account"
                />
                <FormField
                  label={t('staffPersonBank.ifsc')}
                  value={values.ifsc}
                  onChangeText={(text) => set('ifsc')(text.toUpperCase())}
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={11}
                  helper={t('staffPersonBank.ifscHelper')}
                  {...form.field('ifsc')}
                  testID="person-bank-ifsc"
                />
              </>
            ) : null}
            {values.method === 'UPI' ? (
              <FormField
                label={t('staffPersonBank.upiId')}
                value={values.upi}
                onChangeText={set('upi')}
                autoCapitalize="none"
                autoComplete="off"
                keyboardType="email-address"
                helper={t('staffPersonBank.upiHelper')}
                {...form.field('upi')}
                testID="person-bank-upi"
              />
            ) : null}
            <AppText color="textSecondary">
              {values.method === 'CASH'
                ? t('staffPersonBank.cashNote')
                : t('staffPersonBank.usedNote')}
            </AppText>
          </View>
        )
      }
    </PersonTopic>
  );
}
