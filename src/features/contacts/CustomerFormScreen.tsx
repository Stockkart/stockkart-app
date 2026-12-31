/**
 * New customer or edit one: name and phone, then "More details" (email, type, GSTIN, address,
 * state, pincode, DL, PAN). The web's checks run first (a name with letters; at least one of
 * phone, email, GSTIN, PAN or DL); the server's refusal is shown word for word. A valid GSTIN
 * sets the state. Creating is "find or create": a phone or GSTIN the server already knows links
 * that customer to the shop. An edit sends only what changed (`customerUpdateBody`).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { CustomerPartyType } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  TextButton,
  type Choice,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { GST_STATES } from '../../lib/gstStates';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { GstinLookupLine } from './GstinLookupLine';
import {
  CUSTOMER_TYPES,
  customerCreateBody,
  customerFormErrors,
  customerFormOf,
  customerHasMore,
  customerUpdateBody,
  gstinState,
  partyTypeLabel,
  pincodeInput,
  stateName,
  type CustomerForm,
} from './contactsView';

const TYPES: readonly Choice<CustomerPartyType>[] = CUSTOMER_TYPES.map((value) => ({
  value,
  label: partyTypeLabel(value),
}));

export function CustomerFormScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'CustomerForm'>>();
  const { tokens } = useTheme();
  const original = route.params?.customer ?? null;
  const [form, setForm] = useState<CustomerForm>(() => customerFormOf(original));
  const [more, setMore] = useState(() => customerHasMore(form));
  const errors = useFormErrors<keyof CustomerForm>();
  const [stateOpen, setStateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // A field's message goes as soon as the field changes; the "add a phone or ..." message also
  // goes when one of the fields it names is typed.
  const set = (patch: Partial<CustomerForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    for (const key of Object.keys(patch) as Array<keyof CustomerForm>) errors.clear(key);
    if ((['email', 'gstin', 'pan', 'dlNo'] as const).some((key) => key in patch))
      errors.clear('phone');
  };
  const fromGstin = gstinState(form.gstin);
  const failureText = failure ? errorText(failure) : null;

  async function save() {
    if (saving) return;
    const problems = customerFormErrors(form);
    if (!errors.show(problems)) {
      const inMore = (['email', 'gstin', 'pincode'] as const).some((k) => problems[k]);
      if (inMore) setMore(true);
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      if (original) {
        const body = customerUpdateBody(original, form);
        if (Object.keys(body).length === 0) {
          navigation.goBack();
          return;
        }
        const saved = await client.updateCustomer(original.customerId, body);
        navigation.popTo('CustomerDetail', { customer: { ...original, ...saved } });
      } else {
        const saved = await client.createCustomer(customerCreateBody(form));
        navigation.replace('CustomerDetail', { customer: saved });
      }
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  return (
    <Screen
      title={original ? t('customers.editTitle') : t('customers.newTitle')}
      onBack={() => navigation.goBack()}
      backTestID="customer-form-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="customer-form"
      footer={
        <PrimaryButton
          label={t('customers.save')}
          onPress={() => void save()}
          loading={saving}
          testID="customer-form-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="customer-form-error"
          />
        ) : null}
        <FormField
          label={t('customer.name')}
          value={form.name}
          onChangeText={(v) => set({ name: v })}
          autoCapitalize="words"
          {...errors.field('name')}
          testID="customer-form-name"
        />
        <FormField
          label={t('customer.phone')}
          value={form.phone}
          onChangeText={(v) => set({ phone: v })}
          keyboardType="phone-pad"
          maxLength={14}
          {...errors.field('phone')}
          helper={t('customer.phoneHelper')}
          testID="customer-form-phone"
        />
        <TextButton
          label={more ? t('contacts.lessDetails') : t('contacts.moreDetails')}
          icon={more ? 'minus' : 'plus'}
          onPress={() => setMore((m) => !m)}
          link
          testID="customer-form-more"
        />
        {more ? (
          <>
            <FormField
              label={t('contacts.emailOptional')}
              value={form.email}
              onChangeText={(v) => set({ email: v })}
              keyboardType="email-address"
              autoCapitalize="none"
              {...errors.field('email')}
              testID="customer-form-email"
            />
            <AppText variant="secondary" color="textSecondary">
              {t('customers.type')}
            </AppText>
            <ChoiceChips
              choices={TYPES}
              value={form.partyType}
              onChange={(v) => set({ partyType: v })}
              label={t('customers.type')}
              testID="customer-form-type"
            />
            <FormField
              label={t('contacts.gstinOptional')}
              value={form.gstin}
              onChangeText={(v) => set({ gstin: v.toUpperCase() })}
              autoCapitalize="characters"
              maxLength={15}
              {...errors.field('gstin')}
              testID="customer-form-gstin"
            />
            <GstinLookupLine
              gstin={form.gstin}
              party="customer"
              onUse={(fill) => set(fill)}
              testID="customer-form-gstin-lookup"
            />
            <FormField
              label={t('contacts.addressOptional')}
              value={form.line1}
              onChangeText={(v) => set({ line1: v })}
              testID="customer-form-line1"
            />
            <FormField
              label={t('vendor.city')}
              value={form.city}
              onChangeText={(v) => set({ city: v })}
              autoCapitalize="words"
              testID="customer-form-city"
            />
            <PickerField
              label={t('vendor.state')}
              value={stateName(fromGstin ?? form.stateCode)}
              placeholder={t('vendor.pickState')}
              helper={fromGstin ? t('contacts.stateFromGstin') : undefined}
              onPress={() => {
                if (!fromGstin) setStateOpen(true);
              }}
              testID="customer-form-state"
            />
            <FormField
              label={t('contacts.pincodeOptional')}
              value={form.pincode}
              onChangeText={(v) => set({ pincode: pincodeInput(v) })}
              keyboardType="number-pad"
              maxLength={6}
              {...errors.field('pincode')}
              testID="customer-form-pincode"
            />
            <FormField
              label={t('contacts.dlOptional')}
              value={form.dlNo}
              onChangeText={(v) => set({ dlNo: v })}
              autoCapitalize="characters"
              testID="customer-form-dl"
            />
            <FormField
              label={t('contacts.panOptional')}
              value={form.pan}
              onChangeText={(v) => set({ pan: v.toUpperCase() })}
              autoCapitalize="characters"
              maxLength={10}
              testID="customer-form-pan"
            />
          </>
        ) : null}
        {original ? (
          <AppText variant="secondary" color="textSecondary">
            {t('customers.sharedNote')}
          </AppText>
        ) : null}
      </View>
      <OptionSheet
        visible={stateOpen}
        title={t('vendor.state')}
        options={GST_STATES.map((s) => ({ value: s.code, label: s.name }))}
        value={form.stateCode || null}
        onPick={(code) => {
          set({ stateCode: code });
          setStateOpen(false);
        }}
        onCancel={() => setStateOpen(false)}
        testID="customer-form-state-sheet"
      />
    </Screen>
  );
}
