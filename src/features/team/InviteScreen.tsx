/**
 * Invite someone (the web's Invitations page form): an email and a role (Cashier, Manager or
 * Admin), then `POST /shops/{id}/invitations`. Owner only (Team shows the way in to the owner
 * alone). The person needs a StockKart login already; the invitation waits 14 days for them to
 * accept it. A server refusal is shown word for word, except "User not found with email" (404),
 * which says what to do; a full plan (402 `SEAT_LIMIT_REACHED`) offers My Plan.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { InviteRole } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  FormField,
  Notice,
  PrimaryButton,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { roleLabel } from '../more/roles';
import {
  INVITE_ROLES,
  ROLE_LINE,
  inviteEmailError,
  inviteFailureText,
  isSeatLimit,
} from './teamView';

const ROLES: readonly Choice<InviteRole>[] = INVITE_ROLES.map((role) => ({
  value: role,
  label: roleLabel(role),
}));

export function InviteScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('CASHIER');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function send() {
    if (sending) return;
    const problem = inviteEmailError(email);
    setEmailError(problem);
    if (problem) return;
    setSending(true);
    setFailure(null);
    try {
      await client.sendInvitation({ inviteeEmail: email.trim(), role });
      setSent(email.trim().toLowerCase());
      setEmail('');
    } catch (error) {
      setFailure(error);
    } finally {
      setSending(false);
    }
  }

  const text = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('invite.title')}
      onBack={() => navigation.goBack()}
      backTestID="invite-back"
      scroll
      testID="invite"
      footer={
        <PrimaryButton
          label={t('invite.send')}
          onPress={() => void send()}
          loading={sending}
          testID="invite-send"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {sent ? (
          <Notice
            tone="success"
            title={t('invite.sent', { email: sent })}
            line={t('invite.sentLine')}
            testID="invite-sent"
          />
        ) : null}
        {text ? (
          <Notice
            tone="danger"
            title={inviteFailureText(failure) ?? text.title}
            line={text.line}
            action={
              isSeatLimit(failure)
                ? { label: t('team.seePlans'), onPress: () => navigation.navigate('MyPlan') }
                : undefined
            }
            testID="invite-error"
          />
        ) : null}
        <FormField
          label={t('invite.email')}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setEmailError(undefined);
            setSent(null);
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          error={emailError}
          helper={t('invite.emailHelper')}
          testID="invite-email"
        />
        <AppText variant="heading" accessibilityRole="header">
          {t('invite.role')}
        </AppText>
        <ChoiceChips
          choices={ROLES}
          value={role}
          onChange={setRole}
          label={t('invite.role')}
          layout="fill"
          testID="invite-role"
        />
        <AppText color="textSecondary" testID="invite-role-line">
          {t(ROLE_LINE[role])}
        </AppText>
      </View>
    </Screen>
  );
}
