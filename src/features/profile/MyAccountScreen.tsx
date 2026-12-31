/**
 * My account: the signed-in person's own name and phone (`PUT /users/me/profile`) and a password
 * change (`POST /auth/change-password`: the current password, the new one twice). The e-mail is
 * the sign-in name and is shown only. Changing the password keeps this phone signed in and signs
 * the account out everywhere else, which the screen says before it is pressed.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  Collapsible,
  FormField,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { accountErrors, passwordErrors } from './settingsView';

export function MyAccountScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const account = useLoad(() => client.myAccount(), [client]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const form = useFormErrors<'name' | 'phone'>();
  const password = useFormErrors<'current' | 'next' | 'again'>();
  const [busy, setBusy] = useState<null | 'account' | 'password'>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loaded = account.state.data;
  useEffect(() => {
    if (!loaded) return;
    setName(loaded.name ?? '');
    setPhone(loaded.phone ?? '');
  }, [loaded]);

  async function saveAccount() {
    if (busy) return;
    setNotice(null);
    if (!form.show(accountErrors(name, phone))) return;
    setBusy('account');
    setFailure(null);
    try {
      await client.saveMyAccount(name, phone);
      setNotice(t('myAccount.saved'));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function savePassword() {
    if (busy) return;
    setNotice(null);
    if (!password.show(passwordErrors(current, next, again))) return;
    setBusy('password');
    setFailure(null);
    try {
      await client.changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      setNotice(t('myAccount.passwordChanged'));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const failureText = failure
    ? errorText(failure)
    : account.state.status === 'failed'
    ? errorText(account.state.error)
    : null;

  return (
    <Screen
      title={t('myAccount.title')}
      onBack={() => navigation.goBack()}
      backTestID="my-account-back"
      scroll
      scrollRef={form.scrollRef}
      testID="my-account"
      footer={
        loaded ? (
          <PrimaryButton
            label={t('myAccount.save')}
            onPress={() => void saveAccount()}
            loading={busy === 'account'}
            testID="my-account-save"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            action={
              account.state.status === 'failed'
                ? { label: t('common.retry'), icon: 'refresh', onPress: account.reload }
                : undefined
            }
            testID="my-account-error"
          />
        ) : null}
        {notice ? <Notice tone="success" title={notice} testID="my-account-notice" /> : null}
        {!loaded ? (
          account.state.status === 'failed' ? null : (
            <SkeletonList rows={3} testID="my-account-loading" />
          )
        ) : (
          <>
            <View>
              <AppText variant="secondary" color="textSecondary">
                {t('myAccount.email')}
              </AppText>
              <AppText testID="my-account-email">{loaded.email ?? t('common.unnamed')}</AppText>
            </View>
            <FormField
              label={t('myAccount.name')}
              value={name}
              onChangeText={form.changing('name', setName)}
              autoCapitalize="words"
              {...form.field('name')}
              testID="my-account-name"
            />
            <FormField
              label={t('customer.phone')}
              value={phone}
              onChangeText={form.changing('phone', setPhone)}
              keyboardType="phone-pad"
              maxLength={14}
              {...form.field('phone')}
              testID="my-account-phone"
            />
            <Collapsible
              title={t('myAccount.password')}
              summary={t('myAccount.passwordSummary')}
              defaultOpen={false}
              testID="my-account-password"
            >
              <View style={{ gap: tokens.space.md }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('myAccount.passwordLine')}
                </AppText>
                <FormField
                  label={t('myAccount.current')}
                  value={current}
                  onChangeText={password.changing('current', setCurrent)}
                  secureTextEntry
                  autoCapitalize="none"
                  {...password.field('current')}
                  testID="my-account-current"
                />
                <FormField
                  label={t('myAccount.next')}
                  value={next}
                  onChangeText={password.changing('next', setNext)}
                  secureTextEntry
                  autoCapitalize="none"
                  {...password.field('next')}
                  testID="my-account-next"
                />
                <FormField
                  label={t('myAccount.again')}
                  value={again}
                  onChangeText={password.changing('again', setAgain)}
                  secureTextEntry
                  autoCapitalize="none"
                  {...password.field('again')}
                  testID="my-account-again"
                />
                <SecondaryButton
                  label={t('myAccount.changePassword')}
                  icon="lock"
                  onPress={() => void savePassword()}
                  loading={busy === 'password'}
                  testID="my-account-change-password"
                />
              </View>
            </Collapsible>
          </>
        )}
      </View>
    </Screen>
  );
}
