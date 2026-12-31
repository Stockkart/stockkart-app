/**
 * Choose the vendor for the stock entry: search the shop's vendors (`GET /vendors/search`, by name,
 * company or phone), or add a new one. A new vendor needs a name and a phone (the web's rule), and
 * either a GSTIN or the state they are in: inventory-api needs one of the two to work out the GST.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Vendor } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { GST_STATES, gstinShapeOk } from '../../lib/gstStates';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { normalisePhone } from '../sell/CustomerScreen';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { useStockDraft } from './StockDraftContext';

type Found =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; list: Vendor[] }
  | { status: 'failed'; error: unknown };

export interface NewVendorInput {
  name: string;
  phone: string;
  gstin: string;
  stateCode: string;
  city: string;
}

export type NewVendorErrors = Partial<Record<keyof NewVendorInput, string>>;

/** The web's checks before `POST /vendors`. */
export function newVendorErrors(input: NewVendorInput): NewVendorErrors {
  const errors: NewVendorErrors = {};
  if (!/\p{L}/u.test(input.name)) errors.name = t('vendor.nameMissing');
  if (!normalisePhone(input.phone)) errors.phone = t('customer.phoneInvalid');
  const gstin = input.gstin.trim().toUpperCase();
  if (gstin && !gstinShapeOk(gstin)) errors.gstin = t('vendor.gstinInvalid');
  if (!gstin && !input.stateCode) errors.stateCode = t('vendor.stateMissing');
  return errors;
}

export function VendorPickerScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>({ status: 'idle' });
  const [input, setInput] = useState<NewVendorInput>({
    name: '',
    phone: '',
    gstin: '',
    stateCode: '',
    city: '',
  });
  const [errors, setErrors] = useState<NewVendorErrors>({});
  const [stateOpen, setStateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    const text = query.trim();
    if (text === '') {
      setFound({ status: 'idle' });
      return;
    }
    setFound({ status: 'loading' });
    const timer = setTimeout(() => {
      client.searchVendors(text).then(
        (list) => id === run.current && setFound({ status: 'ready', list }),
        (error: unknown) => id === run.current && setFound({ status: 'failed', error }),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  function choose(vendor: Vendor) {
    drafts.update((d) => ({ ...d, vendor, confirmConflict: false }));
    navigation.goBack();
  }

  async function create() {
    const problems = newVendorErrors(input);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setSaving(true);
    setFailure(null);
    try {
      const gstin = input.gstin.trim().toUpperCase();
      const vendor = await client.createVendor({
        name: input.name.trim(),
        contactPhone: normalisePhone(input.phone) ?? undefined,
        ...(gstin ? { gstinUin: gstin } : {}),
        ...(input.stateCode
          ? {
              postalAddress: {
                stateCode: input.stateCode,
                ...(input.city.trim() ? { city: input.city.trim() } : {}),
              },
            }
          : {}),
      });
      choose(vendor);
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const set = (p: Partial<NewVendorInput>) => setInput((i) => ({ ...i, ...p }));
  const stateName = GST_STATES.find((s) => s.code === input.stateCode)?.name ?? '';
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('vendor.title')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-back"
      scroll
      testID="vendor"
    >
      <View style={{ gap: tokens.space.md }}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('vendor.searchPlaceholder')}
          label={t('vendor.searchLabel')}
          clearLabel={t('common.clear')}
          autoFocus
          testID="vendor-search"
        />
        {found.status === 'loading' ? (
          <SkeletonList rows={3} testID="vendor-loading" />
        ) : found.status === 'failed' ? (
          <Notice tone="danger" title={errorText(found.error).title} testID="vendor-search-error" />
        ) : found.status === 'ready' && found.list.length === 0 ? (
          <EmptyState sentence={t('vendor.none')} testID="vendor-none" />
        ) : found.status === 'ready' ? (
          <ListCard testID="vendor-list">
            {found.list.map((v, i) => (
              <ListRow
                key={v.vendorId}
                icon="vendor"
                label={v.name}
                line={
                  [v.companyName, v.contactPhone, v.gstinUin].filter(Boolean).join(' · ') ||
                  undefined
                }
                onPress={() => choose(v)}
                last={i === found.list.length - 1}
                testID={`vendor-row-${v.vendorId}`}
              />
            ))}
          </ListCard>
        ) : (
          <AppText color="textSecondary">{t('vendor.hint')}</AppText>
        )}

        <AppText
          variant="heading"
          accessibilityRole="header"
          style={{ marginTop: tokens.space.md }}
        >
          {t('vendor.newTitle')}
        </AppText>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="vendor-error"
          />
        ) : null}
        <FormField
          label={t('vendor.name')}
          value={input.name}
          onChangeText={(v) => set({ name: v })}
          autoCapitalize="words"
          error={errors.name}
          testID="vendor-name"
        />
        <FormField
          label={t('customer.phone')}
          value={input.phone}
          onChangeText={(v) => set({ phone: v })}
          keyboardType="phone-pad"
          maxLength={14}
          error={errors.phone}
          testID="vendor-phone"
        />
        <FormField
          label={t('vendor.gstin')}
          value={input.gstin}
          onChangeText={(v) => set({ gstin: v.toUpperCase() })}
          autoCapitalize="characters"
          maxLength={15}
          error={errors.gstin}
          helper={t('vendor.gstinHelper')}
          testID="vendor-gstin"
        />
        {input.gstin.trim() === '' ? (
          <>
            <PickerField
              label={t('vendor.state')}
              value={stateName}
              placeholder={t('vendor.pickState')}
              onPress={() => setStateOpen(true)}
              error={errors.stateCode}
              testID="vendor-state"
            />
            <FormField
              label={t('vendor.city')}
              value={input.city}
              onChangeText={(v) => set({ city: v })}
              autoCapitalize="words"
              testID="vendor-city"
            />
          </>
        ) : null}
        <PrimaryButton
          label={t('vendor.save')}
          onPress={() => void create()}
          loading={saving}
          testID="vendor-save"
        />
      </View>
      <OptionSheet
        visible={stateOpen}
        title={t('vendor.state')}
        options={GST_STATES.map((s) => ({ value: s.code, label: s.name }))}
        value={input.stateCode || null}
        onPick={(code) => {
          set({ stateCode: code });
          setStateOpen(false);
        }}
        onCancel={() => setStateOpen(false)}
        testID="vendor-state-sheet"
      />
    </Screen>
  );
}
