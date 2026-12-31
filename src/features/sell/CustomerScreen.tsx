/**
 * Who the bill is for. Search the shop's saved customers (`GET /customers?q=`, by name or phone)
 * and tap one, or type a new name and phone: the server finds or creates that customer when the
 * bill is saved (the web's Scan & Sell does the same). Credit needs a saved customer, so a new
 * one is saved before the bill can go on credit.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Customer } from '../../api/contracts';
import { useBill, useServices } from '../../app/services';
import {
  AppText,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { billCustomerOf } from './billController';
import { SEARCH_DEBOUNCE_MS } from './directAdd';

/** A 10-digit Indian mobile, optionally written with +91 (the web's PhoneInput rule). */
export function normalisePhone(text: string): string | null {
  const digits = text.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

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
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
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
    setNameError(trimmed ? undefined : t('customer.nameMissing'));
    setPhoneError(ten ? undefined : t('customer.phoneInvalid'));
    if (!trimmed || !ten) return;
    void save({ name: trimmed, phone: ten });
  }

  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('customer.title')}
      onBack={() => navigation.goBack()}
      backTestID="customer-back"
      scroll
      testID="customer"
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
          <EmptyState sentence={t('customer.noneFound')} testID="customer-none" />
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

        <AppText
          variant="heading"
          accessibilityRole="header"
          style={{ marginTop: tokens.space.md }}
        >
          {t('customer.newTitle')}
        </AppText>
        <FormField
          label={t('customer.name')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          error={nameError}
          testID="customer-name"
        />
        <FormField
          label={t('customer.phone')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={14}
          error={phoneError}
          helper={t('customer.phoneHelper')}
          testID="customer-phone"
        />
        <PrimaryButton
          label={t('customer.useNew')}
          onPress={saveNew}
          loading={saving}
          testID="customer-save"
        />
      </View>
    </Screen>
  );
}
