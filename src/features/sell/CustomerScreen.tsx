/**
 * Who the bill is for. Search the shop's saved customers (`GET /customers?q=`, by name or phone)
 * and tap one, or press "New customer" (pinned) and type a name and phone: the server finds or
 * creates that customer when the bill is saved (the web's Scan & Sell does the same). Credit needs
 * a saved customer, so a new one is saved before the bill can go on credit.
 *
 * The new-customer form is its own step with "Use this customer" pinned; what was typed in the
 * search box starts it (digits as the phone, anything else as the name). "For a business" holds
 * the customer's GSTIN and address, which the web's Scan & Sell also sends with the bill (they
 * print on the GST bill; the server checks the GSTIN and its words are shown).
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Customer } from '../../api/contracts';
import { useBill, useServices } from '../../app/services';
import {
  Collapsible,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { normalisePhone } from '../../lib/phone';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { billCustomerOf } from './billController';
import { SEARCH_DEBOUNCE_MS } from './directAdd';

const GSTIN_LENGTH = 15;

/** A 10-digit Indian mobile, optionally written with +91 (kept here for older imports). */
export { normalisePhone } from '../../lib/phone';

export function CustomerScreen() {
  const { client } = useServices();
  const { bill } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<
    | { status: 'loading' }
    | { status: 'ready'; list: Customer[] }
    | { status: 'failed'; error: unknown }
  >({ status: 'loading' });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [adding, setAdding] = useState(false);
  const form = useFormErrors<'name' | 'phone' | 'gstin'>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    setFound({ status: 'loading' });
    const timer = setTimeout(() => {
      client.customers(query).then(
        (answer) => {
          if (id === run.current)
            setFound({ status: 'ready', list: (answer.data ?? []).filter((c) => !c.isGeneral) });
        },
        (error: unknown) => {
          if (id === run.current) setFound({ status: 'failed', error });
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  async function save(customer: Parameters<typeof bill.setCustomer>[0]) {
    setSaving(true);
    setFailure(null);
    try {
      await bill.setCustomer(customer);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  function saveNew() {
    const trimmed = name.trim();
    const ten = normalisePhone(phone);
    const taxId = gstin.replace(/\s/g, '').toUpperCase();
    const ok = form.show({
      name: trimmed ? undefined : t('customer.nameMissing'),
      phone: ten ? undefined : t('customer.phoneInvalid'),
      gstin: taxId === '' || taxId.length === GSTIN_LENGTH ? undefined : t('customer.gstinInvalid'),
    });
    if (!ok || !ten) return;
    void save({
      name: trimmed,
      phone: ten,
      ...(taxId ? { gstin: taxId } : {}),
      ...(address.trim() ? { address: address.trim() } : {}),
    });
  }

  function startNew() {
    const start = newCustomerStart(query);
    setName(start.name);
    setPhone(start.phone);
    setGstin('');
    setAddress('');
    form.clearAll();
    setFailure(null);
    setAdding(true);
  }

  const failureText = failure ? errorText(failure) : null;

  if (adding) {
    return (
      <Screen
        title={t('customer.newTitle')}
        onBack={() => setAdding(false)}
        backTestID="customer-back"
        scroll
        scrollRef={form.scrollRef}
        testID="customer"
        footer={
          <PrimaryButton
            label={t('customer.useNew')}
            onPress={saveNew}
            loading={saving}
            testID="customer-save"
          />
        }
      >
        <View style={{ gap: tokens.space.md }}>
          {failureText ? (
            <Notice
              tone="danger"
              title={failureText.title}
              line={failureText.line}
              testID="customer-error"
            />
          ) : null}
          <FormField
            label={t('customer.name')}
            value={name}
            onChangeText={form.changing('name', setName)}
            autoCapitalize="words"
            {...form.field('name')}
            testID="customer-name"
          />
          <FormField
            label={t('customer.phone')}
            value={phone}
            onChangeText={form.changing('phone', setPhone)}
            keyboardType="phone-pad"
            maxLength={14}
            helper={t('customer.phoneHelper')}
            {...form.field('phone')}
            testID="customer-phone"
          />
          <Collapsible
            title={t('customer.business')}
            summary={gstin || address ? undefined : t('customer.businessNone')}
            open={form.errors.gstin ? true : undefined}
            testID="customer-business"
          >
            <View style={{ gap: tokens.space.md }}>
              <FormField
                label={t('customer.gstin')}
                value={gstin}
                onChangeText={form.changing('gstin', (v: string) => setGstin(v.toUpperCase()))}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={GSTIN_LENGTH}
                helper={t('customer.gstinHelper')}
                {...form.field('gstin')}
                testID="customer-gstin"
              />
              <FormField
                label={t('customer.address')}
                value={address}
                onChangeText={setAddress}
                autoCapitalize="words"
                testID="customer-address"
              />
            </View>
          </Collapsible>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      title={t('customer.title')}
      onBack={() => navigation.goBack()}
      backTestID="customer-back"
      scroll
      testID="customer"
      footer={
        <PrimaryButton
          label={t('customer.newTitle')}
          icon="plus"
          onPress={startNew}
          disabled={saving}
          testID="customer-new"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="customer-error"
          />
        ) : null}
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('customer.searchPlaceholder')}
          label={t('customer.searchLabel')}
          clearLabel={t('common.clear')}
          testID="customer-search"
        />
        {found.status === 'loading' ? (
          <SkeletonList rows={3} testID="customer-loading" />
        ) : found.status === 'failed' ? (
          <Notice tone="danger" title={errorText(found.error).title} testID="customer-list-error" />
        ) : found.list.length === 0 ? (
          <EmptyState
            icon="person"
            sentence={query.trim() ? t('customer.noneFound') : t('customer.noneSaved')}
            testID="customer-none"
          />
        ) : (
          <ListCard testID="customer-list">
            {found.list.map((c, i) => (
              <ListRow
                key={c.customerId}
                icon="person"
                label={c.name ?? t('common.unnamed')}
                line={c.phone ?? undefined}
                onPress={() => void save(billCustomerOf(c))}
                disabled={saving}
                last={i === found.list.length - 1}
                testID={`customer-row-${c.customerId}`}
              />
            ))}
          </ListCard>
        )}
      </View>
    </Screen>
  );
}

/** What the new-customer form starts with: digits typed in the search are the phone, else the name. */
export function newCustomerStart(query: string): { name: string; phone: string } {
  const text = query.trim();
  if (text === '') return { name: '', phone: '' };
  return /^[+\d][\d\s-]*$/.test(text) ? { name: '', phone: text } : { name: text, phone: '' };
}
