/**
 * My Invitations (the web's My Invitations page): invitations sent to me (`GET /users/invitations`)
 * with Accept (`POST /invitations/{id}/accept`). Accepting adds the shop to my shops, so the app
 * then shows the shop list to open it.
 *
 * `InvitationsForYou` is the same list as a block for the shop picker and the no-shop screen: it
 * draws nothing until there is an invitation that can still be accepted, and nothing when the
 * list cannot be read (the picker's own job comes first).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Invitation } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  EmptyState,
  Notice,
  RefreshScroll,
  Screen,
  PrimaryButton,
  SkeletonList,
} from '../../components';
import { dotJoin } from '../../lib/text';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { instantLabel } from '../../lib/instant';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { roleLabel } from '../more/roles';
import { openInvitations } from './teamView';

interface ListProps {
  invitations: readonly Invitation[];
  onAccepted(): void;
  testID: string;
}

function InvitationCards({ invitations, onAccepted, testID }: ListProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  async function accept(invite: Invitation) {
    if (busy) return;
    setBusy(invite.invitationId);
    setFailure(null);
    try {
      await client.acceptInvitation(invite.invitationId);
      onAccepted();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const text = failure ? errorText(failure) : null;
  return (
    <View style={{ gap: tokens.space.sm }}>
      {text ? (
        <Notice tone="danger" title={text.title} line={text.line} testID={`${testID}-error`} />
      ) : null}
      {invitations.map((invite) => (
        <Card key={invite.invitationId} testID={`${testID}-${invite.invitationId}`}>
          <AppText variant="heading">{invite.shopName?.trim() || t('myInvites.aShop')}</AppText>
          <AppText variant="secondary" color="textSecondary">
            {dotJoin(
              t('myInvites.asRole', { role: roleLabel(invite.role) }),
              invite.inviterName?.trim()
                ? t('myInvites.from', { name: invite.inviterName.trim() })
                : '',
              invite.expiresAt ? t('team.expires', { day: instantLabel(invite.expiresAt) }) : '',
            )}
          </AppText>
          <View style={{ marginTop: tokens.space.sm }}>
            <PrimaryButton
              label={t('myInvites.accept')}
              icon="check"
              onPress={() => void accept(invite)}
              loading={busy === invite.invitationId}
              disabled={busy !== null && busy !== invite.invitationId}
              testID={`${testID}-${invite.invitationId}-accept`}
            />
          </View>
        </Card>
      ))}
    </View>
  );
}

/** "Invitations for you" on the shop picker; nothing when there are none. */
export function InvitationsForYou() {
  const { client, session } = useServices();
  const { tokens } = useTheme();
  const { state } = useLoad(() => client.myInvitations(), [client]);
  const open = state.status === 'ready' ? openInvitations(state.data) : [];
  if (open.length === 0) return null;
  return (
    <View style={{ gap: tokens.space.sm }} testID="invites-for-you">
      <AppText variant="heading" accessibilityRole="header">
        {t('myInvites.forYou')}
      </AppText>
      <InvitationCards
        invitations={open}
        onAccepted={() => void session.showShops()}
        testID="invites-for-you"
      />
    </View>
  );
}

export function MyInvitationsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, session } = useServices();
  const { state, refreshing, reload } = useLoad(() => client.myInvitations(), [client]);
  const open = state.data ? openInvitations(state.data) : null;
  const text = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={t('myInvites.title')}
      onBack={() => navigation.goBack()}
      backTestID="my-invites-back"
      testID="my-invites"
    >
      <RefreshScroll refreshing={refreshing} onRefresh={reload}>
        {text ? (
          <Notice
            tone="danger"
            title={text.title}
            line={text.line}
            action={
              text.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="my-invites-error"
          />
        ) : null}
        {!open ? (
          state.status === 'failed' ? null : (
            <SkeletonList rows={2} testID="my-invites-loading" />
          )
        ) : open.length === 0 ? (
          <EmptyState sentence={t('myInvites.none')} testID="my-invites-empty" />
        ) : (
          <>
            <AppText color="textSecondary">{t('myInvites.line')}</AppText>
            <InvitationCards
              invitations={open}
              onAccepted={() => void session.showShops()}
              testID="my-invites"
            />
          </>
        )}
      </RefreshScroll>
    </Screen>
  );
}
