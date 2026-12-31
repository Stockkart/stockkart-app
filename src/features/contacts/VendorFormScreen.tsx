/**
 * New vendor or edit one: name, phone, GSTIN, state and city, then "More details" (email,
 * company, address, pincode, DL). The web's checks run first: a name with letters, a phone or an
 * email, and a GSTIN or the state (inventory-api asks for one of the two on every save, so a
 * vendor saved without either can only be edited once the state is added here). The server's
 * refusal is shown word for word. An edit sends only what changed (`vendorUpdateBody`).
 * With the Taxes module, a complete GSTIN is looked up with the GST network and "Use these
 * details" fills the name and address. Business type is one of the web's four, or the shop's own
 * word.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { CreateVendorRequest } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  TextButton,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { GST_STATES } from '../../lib/gstStates';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { GstinLookupLine } from './GstinLookupLine';
import {
  gstinState,
  isPresetBusinessType,
  VENDOR_BUSINESS_TYPES,
  pincodeInput,
  stateName,
  vendorCreateBody,
  vendorFormErrors,
  vendorFormOf,
  vendorHasMore,
  vendorUpdateBody,
  type VendorForm,
} from './contactsView';

export function VendorFormScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'VendorForm'>>();
  const { tokens } = useTheme();
  const original = route.params?.vendor ?? null;
  const [form, setForm] = useState<VendorForm>(() => vendorFormOf(original));
  const [more, setMore] = useState(() => vendorHasMore(form));
  const errors = useFormErrors<keyof VendorForm>();
  const [stateOpen, setStateOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  // "Other": the shop's own word is typed in a field under the picker.
  const [ownType, setOwnType] = useState(
    () => form.businessType !== '' && !isPresetBusinessType(form.businessType),
  );
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // A field's message goes as soon as the field changes; the "add a phone or ..." message also
  // goes when one of the fields it names is typed.
  const set = (patch: Partial<VendorForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    for (const key of Object.keys(patch) as Array<keyof VendorForm>) errors.clear(key);
    if ((['email'] as const).some((key) => key in patch)) errors.clear('phone');
    // A GSTIN names the state, so a typed GSTIN answers "choose the state" too.
    if ('gstin' in patch) errors.clear('stateCode');
  };
  const fromGstin = gstinState(form.gstin);
  const failureText = failure ? errorText(failure) : null;

  async function save() {
    if (saving) return;
    const problems = vendorFormErrors(form);
    if (!errors.show(problems)) {
      if (problems.email || problems.pincode) setMore(true);
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      if (original) {
        const body = vendorUpdateBody(original, form);
        if (Object.keys(body).length === 0) {
          navigation.goBack();
          return;
        }
        const saved = await client.updateVendor(original.vendorId, body);
        navigation.popTo('VendorDetail', { vendorId: original.vendorId, name: saved?.name });
      } else {
        // The form refuses a save without a state, so the address always carries one.
        const saved = await client.createVendor(vendorCreateBody(form) as CreateVendorRequest);
        navigation.replace('VendorDetail', { vendorId: saved.vendorId, name: saved.name });
      }
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  return (
    <Screen
      title={original ? t('vendors.editTitle') : t('vendor.newTitle')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-form-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="vendor-form"
      footer={
        <PrimaryButton
          label={t('vendor.save')}
          onPress={() => void save()}
          loading={saving}
          testID="vendor-form-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="vendor-form-error"
          />
        ) : null}
        <FormField
          label={t('vendor.name')}
          value={form.name}
          onChangeText={(v) => set({ name: v })}
          autoCapitalize="words"
          {...errors.field('name')}
          testID="vendor-form-name"
        />
        <FormField
          label={t('customer.phone')}
          value={form.phone}
          onChangeText={(v) => set({ phone: v })}
          keyboardType="phone-pad"
          maxLength={14}
          {...errors.field('phone')}
          helper={t('vendors.phoneHelper')}
          testID="vendor-form-phone"
        />
        <FormField
          label={t('vendor.gstin')}
          value={form.gstin}
          onChangeText={(v) => set({ gstin: v.toUpperCase() })}
          autoCapitalize="characters"
          maxLength={15}
          {...errors.field('gstin')}
          helper={t('vendor.gstinHelper')}
          testID="vendor-form-gstin"
        />
        <GstinLookupLine
          gstin={form.gstin}
          party="vendor"
          onUse={(fill) => {
            set(fill);
            if (fill.line1 || fill.pincode) setMore(true);
          }}
          testID="vendor-form-gstin-lookup"
        />
        <PickerField
          label={t('vendor.state')}
          value={stateName(fromGstin ?? form.stateCode)}
          placeholder={t('vendor.pickState')}
          helper={fromGstin ? t('contacts.stateFromGstin') : undefined}
          {...errors.field('stateCode')}
          onPress={() => {
            if (!fromGstin) setStateOpen(true);
          }}
          testID="vendor-form-state"
        />
        <FormField
          label={t('vendor.city')}
          value={form.city}
          onChangeText={(v) => set({ city: v })}
          autoCapitalize="words"
          testID="vendor-form-city"
        />
        <TextButton
          label={more ? t('contacts.lessDetails') : t('contacts.moreDetails')}
          icon={more ? 'minus' : 'plus'}
          onPress={() => setMore((m) => !m)}
          link
          testID="vendor-form-more"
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
              testID="vendor-form-email"
            />
            <FormField
              label={t('vendors.companyOptional')}
              value={form.companyName}
              onChangeText={(v) => set({ companyName: v })}
              autoCapitalize="words"
              testID="vendor-form-company"
            />
            <FormField
              label={t('contacts.addressOptional')}
              value={form.line1}
              onChangeText={(v) => set({ line1: v })}
              testID="vendor-form-line1"
            />
            <FormField
              label={t('contacts.pincodeOptional')}
              value={form.pincode}
              onChangeText={(v) => set({ pincode: pincodeInput(v) })}
              keyboardType="number-pad"
              maxLength={6}
              {...errors.field('pincode')}
              testID="vendor-form-pincode"
            />
            <FormField
              label={t('contacts.dlOptional')}
              value={form.dlNo}
              onChangeText={(v) => set({ dlNo: v })}
              autoCapitalize="characters"
              testID="vendor-form-dl"
            />
            <PickerField
              label={t('vendors.businessType')}
              value={
                ownType
                  ? t('vendors.typeOther')
                  : form.businessType
                  ? businessTypeLabel(form.businessType)
                  : ''
              }
              placeholder={t('vendors.typeNotSet')}
              onPress={() => setTypeOpen(true)}
              testID="vendor-form-type"
            />
            {ownType ? (
              <FormField
                label={t('vendors.typeOwn')}
                value={form.businessType}
                onChangeText={(v) => set({ businessType: v.toUpperCase() })}
                autoCapitalize="characters"
                maxLength={40}
                testID="vendor-form-type-own"
              />
            ) : null}
          </>
        ) : null}
        {original ? (
          <AppText variant="secondary" color="textSecondary">
            {t('vendors.sharedNote')}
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
        testID="vendor-form-state-sheet"
      />
      <OptionSheet
        visible={typeOpen}
        title={t('vendors.businessType')}
        options={[
          ...VENDOR_BUSINESS_TYPES.map((v) => ({ value: v, label: businessTypeLabel(v) })),
          { value: 'OTHER', label: t('vendors.typeOther') },
        ]}
        value={ownType ? 'OTHER' : form.businessType || null}
        onPick={(value) => {
          setTypeOpen(false);
          if (value === 'OTHER') {
            setOwnType(true);
            set({ businessType: '' });
          } else {
            setOwnType(false);
            set({ businessType: value });
          }
        }}
        onCancel={() => setTypeOpen(false)}
        testID="vendor-form-type-sheet"
      />
    </Screen>
  );
}

/** "Retail", "Manufacturer", "Distributor", "C&F". */
function businessTypeLabel(value: string): string {
  switch (value.trim().toUpperCase()) {
    case 'RETAIL':
      return t('vendors.typeRetail');
    case 'MANUFACTURER':
      return t('vendors.typeManufacturer');
    case 'DISTRIBUTOR':
      return t('vendors.typeDistributor');
    case 'C&F':
      return t('vendors.typeCnf');
    default:
      return value;
  }
}
