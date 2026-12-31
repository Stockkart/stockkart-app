/**
 * Choose the vendor for the stock entry. The shop's vendors are listed at once (`GET /vendors`,
 * its first page) and the search narrows them (`GET /vendors/search`, by name, company or phone).
 * "New vendor" is pinned at the bottom and opens the form: name and phone first, then the state.
 * A new vendor needs a name and a phone (the web's rule), and either a GSTIN or the state they
 * are in: inventory-api needs one of the two to work out the GST. The state is asked up front
 * because it is needed unless a GSTIN is typed; GSTIN and city are under "More details".
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Vendor } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Collapsible,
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
  useFieldChain,
  useFormErrors,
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
  if (!gstin && !input.stateCode) errors.stateCode = t('vendor.pickStateMissing');
  return errors;
}

/** The one line under a vendor's name: the phone, else the GSTIN, else the city. */
export function vendorLine(vendor: Vendor): string | undefined {
  return (
    (
      vendor.contactPhone ||
      vendor.gstinUin ||
      vendor.postalAddress?.city ||
      vendor.companyName
    )?.trim() || undefined
  );
}

const EMPTY_INPUT: NewVendorInput = { name: '', phone: '', gstin: '', stateCode: '', city: '' };

export function VendorPickerScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>({ status: 'loading' });
  const [adding, setAdding] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    const text = query.trim();
    setFound({ status: 'loading' });
    const ask = () =>
      (text === ''
        ? client.vendorList('', 0, 30).then((page): Vendor[] => page?.data ?? [])
        : client.searchVendors(text)
      ).then(
        (list) => id === run.current && setFound({ status: 'ready', list }),
        (error: unknown) => id === run.current && setFound({ status: 'failed', error }),
      );
    // The first list comes at once; a search waits for the typing to pause.
    const timer = setTimeout(ask, text === '' ? 0 : SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  function choose(vendor: Vendor) {
    drafts.update((d) => ({ ...d, vendor, confirmConflict: false }));
    navigation.goBack();
  }

  if (adding) {
    return (
      <NewVendorForm startName={query.trim()} onBack={() => setAdding(false)} onSaved={choose} />
    );
  }

  const searching = query.trim() !== '';
  return (
    <Screen
      title={t('vendor.pickTitle')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-back"
      scroll
      testID="vendor"
      footer={
        <PrimaryButton
          label={t('vendor.newTitle')}
          icon="plus"
          onPress={() => setAdding(true)}
          testID="vendor-new"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('vendor.searchPlaceholder')}
          label={t('vendor.searchLabel')}
          clearLabel={t('common.clear')}
          testID="vendor-search"
        />
        {found.status === 'loading' ? (
          <SkeletonList rows={4} testID="vendor-loading" />
        ) : found.status === 'failed' ? (
          <Notice tone="danger" title={errorText(found.error).title} testID="vendor-search-error" />
        ) : found.list.length === 0 ? (
          <EmptyState
            icon="vendor"
            sentence={searching ? t('vendor.none') : t('vendor.noneYet')}
            testID="vendor-none"
          />
        ) : (
          <>
            {!searching ? (
              <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
                {t('vendor.yours')}
              </AppText>
            ) : null}
            <ListCard testID="vendor-list">
              {found.list.map((v, i) => (
                <ListRow
                  key={v.vendorId}
                  icon="vendor"
                  label={v.name}
                  line={vendorLine(v)}
                  onPress={() => choose(v)}
                  last={i === found.list.length - 1}
                  testID={`vendor-row-${v.vendorId}`}
                />
              ))}
            </ListCard>
          </>
        )}
      </View>
    </Screen>
  );
}

type VendorField = 'name' | 'phone' | 'stateCode' | 'gstin';

function NewVendorForm({
  startName,
  onBack,
  onSaved,
}: {
  startName: string;
  onBack: () => void;
  onSaved: (vendor: Vendor) => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  // A search that found nobody is most likely the new vendor's name.
  const [input, setInput] = useState<NewVendorInput>({
    ...EMPTY_INPUT,
    name: /^[\d\s+-]*$/.test(startName) ? '' : startName,
  });
  const [stateOpen, setStateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const form = useFormErrors<VendorField>();
  const chain = useFieldChain(['name', 'phone', 'gstin', 'city'] as const);

  const set = (p: Partial<NewVendorInput>) => setInput((i) => ({ ...i, ...p }));
  const hasGstin = input.gstin.trim() !== '';

  async function create() {
    const problems = newVendorErrors(input);
    // A GSTIN that is wrong sits under "More details": open it so the message shows.
    if (problems.gstin) setMoreOpen(true);
    if (!form.show(problems)) return;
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
      onSaved(vendor);
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const stateName = GST_STATES.find((s) => s.code === input.stateCode)?.name ?? '';
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('vendor.newTitle')}
      onBack={onBack}
      backTestID="vendor-new-back"
      scroll
      scrollRef={form.scrollRef}
      testID="vendor-new-form"
      footer={
        <PrimaryButton
          label={t('vendor.save')}
          onPress={() => void create()}
          loading={saving}
          testID="vendor-save"
        />
      }
    >
      <View>
        {failureText ? (
          <View style={{ marginBottom: tokens.space.md }}>
            <Notice
              tone="danger"
              title={failureText.title}
              line={failureText.line}
              testID="vendor-error"
            />
          </View>
        ) : null}
        <FormField
          label={t('vendor.name')}
          value={input.name}
          onChangeText={form.changing('name', (v: string) => set({ name: v }))}
          autoCapitalize="words"
          autoFocus
          {...form.field('name')}
          {...chain.field('name')}
          testID="vendor-name"
        />
        <FormField
          label={t('customer.phone')}
          value={input.phone}
          onChangeText={form.changing('phone', (v: string) => set({ phone: v }))}
          keyboardType="phone-pad"
          inputMode="tel"
          maxLength={14}
          {...form.field('phone')}
          {...chain.field('phone')}
          testID="vendor-phone"
        />
        {hasGstin ? (
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginBottom: tokens.space.md }}
            testID="vendor-state-not-needed"
          >
            {t('vendor.stateFromGstin')}
          </AppText>
        ) : (
          <PickerField
            label={t('vendor.state')}
            value={stateName}
            placeholder={t('vendor.pickState')}
            onPress={() => setStateOpen(true)}
            helper={t('vendor.stateHelper')}
            {...form.field('stateCode')}
            testID="vendor-state"
          />
        )}
        <Collapsible
          title={t('vendor.more')}
          summary={t('vendor.moreSummary')}
          open={moreOpen}
          onToggle={setMoreOpen}
          testID="vendor-more"
        >
          <FormField
            label={t('vendor.gstin')}
            value={input.gstin}
            onChangeText={form.changing('gstin', (v: string) => {
              form.clear('stateCode');
              set({ gstin: v.toUpperCase() });
            })}
            autoCapitalize="characters"
            maxLength={15}
            helper={t('vendor.pickGstinHelper')}
            {...form.field('gstin')}
            {...chain.field('gstin')}
            testID="vendor-gstin"
          />
          {!hasGstin ? (
            <FormField
              label={t('vendor.city')}
              value={input.city}
              onChangeText={(v) => set({ city: v })}
              autoCapitalize="words"
              {...chain.field('city')}
              testID="vendor-city"
            />
          ) : null}
        </Collapsible>
      </View>
      <OptionSheet
        visible={stateOpen}
        title={t('vendor.state')}
        options={GST_STATES.map((s) => ({ value: s.code, label: s.name }))}
        value={input.stateCode || null}
        onPick={(code) => {
          form.clear('stateCode');
          set({ stateCode: code });
          setStateOpen(false);
        }}
        onCancel={() => setStateOpen(false)}
        testID="vendor-state-sheet"
      />
    </Screen>
  );
}
