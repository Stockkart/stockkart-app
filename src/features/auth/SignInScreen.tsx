/**
 * Sign in with the same email and password as the web (`POST /auth/login`), or with Google when
 * the build has a Google client id. The server's refusal ("Invalid email or password") is shown
 * word for word. Creating an account and resetting a password happen on the web: the links open
 * it in the browser.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useSession } from '../../app/services';
import {
  AppMark,
  AppText,
  FormField,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useTheme } from '../../theme';

type Busy = 'password' | 'google' | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInScreen() {
  const { session, googleSignIn, openUrl, webUrl } = useServices();
  const state = useSession();
  const { tokens } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [busy, setBusy] = useState<Busy>(null);
  const [failure, setFailure] = useState<{ title: string; line?: string } | null>(null);
  const expired = state.phase === 'signedOut' && state.expired;

  async function run(kind: Exclude<Busy, null>, work: () => Promise<void>) {
    setBusy(kind);
    setFailure(null);
    try {
      await work();
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  function submit() {
    const trimmed = email.trim();
    const badEmail = EMAIL.test(trimmed) ? undefined : t('signIn.emailInvalid');
    const badPassword = password.length > 0 ? undefined : t('signIn.passwordMissing');
    setEmailError(badEmail);
    setPasswordError(badPassword);
    if (badEmail || badPassword) return;
    void run('password', () => session.signIn({ email: trimmed, password }));
  }

  function google() {
    if (!googleSignIn) return;
    void run('google', async () => {
      const result = await googleSignIn.getIdToken();
      if (result.kind === 'cancelled') return;
      if (result.kind === 'unavailable') {
        setFailure({ title: t('signIn.googleUnavailable') });
        return;
      }
      await session.signIn({ idToken: result.idToken, loginType: 'google' });
    });
  }

  return (
    <Screen scroll testID="sign-in">
      <View style={{ alignItems: 'center', marginTop: tokens.space.xl, gap: tokens.space.md }}>
        <AppMark />
        <AppText variant="title" align="center" accessibilityRole="header">
          {t('signIn.title')}
        </AppText>
        <AppText color="textSecondary" align="center">
          {t('signIn.subtitle')}
        </AppText>
      </View>
      <View style={{ marginTop: tokens.space.xl, gap: tokens.space.sm }}>
        {expired ? (
          <Notice tone="warning" title={t('signIn.expired')} testID="sign-in-expired" />
        ) : null}
        {failure ? (
          <Notice tone="danger" title={failure.title} line={failure.line} testID="sign-in-error" />
        ) : null}
        <FormField
          label={t('signIn.email')}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setEmailError(undefined);
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          textContentType="emailAddress"
          returnKeyType="next"
          error={emailError}
          testID="sign-in-email"
        />
        <FormField
          label={t('signIn.password')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setPasswordError(undefined);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={passwordError}
          testID="sign-in-password"
        />
        <PrimaryButton
          label={t('signIn.submit')}
          onPress={submit}
          loading={busy === 'password'}
          disabled={busy !== null}
          testID="sign-in-submit"
        />
        {googleSignIn ? (
          <SecondaryButton
            label={t('signIn.google')}
            onPress={google}
            loading={busy === 'google'}
            disabled={busy !== null}
            testID="sign-in-google"
          />
        ) : null}
        <TextButton
          label={t('signIn.forgot')}
          onPress={() => openUrl(`${webUrl}/forgot-password`)}
          testID="sign-in-forgot"
        />
        <TextButton
          label={t('signIn.noAccount')}
          onPress={() => openUrl(`${webUrl}/signup`)}
          testID="sign-in-signup"
        />
      </View>
    </Screen>
  );
}
