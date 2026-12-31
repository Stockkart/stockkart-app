/**
 * Team (the web's Shop Users, Invitations and Join Requests pages, one screen with three chips).
 * People: who works in the shop, with the role they have here (`GET /shops/{id}/users`); Team app
 * logins are listed apart under Workers. Invites: the invitations the owner sent. Requests:
 * people who asked to join, with Approve (a confirm sheet names the role it gives) and Reject.
 *
 * The server lets only the shop's owner send invitations or read and answer join requests (it
 * answers 401 / 400 to anyone else, and a 401 signs this app out), so Invites, Requests and
 * "Invite someone" show only when `access.owner` is true. People needs `team.manageShopUsers`.
 * For the owner, a person's row opens their page (`TeamMemberScreen`): role and access switches.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { JoinRequest } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  Chip,
  ChoiceChips,
  ConfirmSheet,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  RefreshScroll,
  Screen,
  SecondaryButton,
  SkeletonList,
  type Choice,
  type ChipTone,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { instantLabel } from '../../lib/instant';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { roleLabel } from '../more/roles';
import {
  grantedRole,
  inviteRows,
  isSeatLimit,
  peopleView,
  requestsView,
  startTab,
  teamTabs,
  type TeamTab,
} from './teamView';

const INVITE_TONE: Record<string, ChipTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REJECTED: 'neutral',
  EXPIRED: 'neutral',
};

export function TeamScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'Team'>>();
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const tabs = teamTabs(access);
  const owner = access?.owner === true;
  const canPeople = tabs.includes('people');
  const [chosen, setChosen] = useState<TeamTab | null>(null);
  const tab = chosen && tabs.includes(chosen) ? chosen : startTab(tabs, route.params?.start);

  const people = useLoad(
    () => (canPeople ? client.shopMembers() : Promise.resolve([])),
    [client, canPeople],
  );
  const invites = useLoad(
    () => (owner ? client.shopInvitations() : Promise.resolve([])),
    [client, owner],
  );
  const requests = useLoad(
    () => (owner ? client.joinRequests() : Promise.resolve([])),
    [client, owner],
  );
  // Back from Invite: the new invitation is in the list.
  useFocusReload(invites.reload);

  const [deciding, setDeciding] = useState<{ request: JoinRequest; approve: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  async function decide(request: JoinRequest, approve: boolean) {
    setDeciding(null);
    if (busy) return;
    setBusy(request.requestId);
    setFailure(null);
    try {
      await client.processJoinRequest(request.requestId, approve ? 'ACCEPT' : 'REJECT');
      requests.reload();
      if (approve) people.reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const peopleData = people.state.data ? peopleView(people.state.data) : null;
  const inviteData = invites.state.data ? inviteRows(invites.state.data) : null;
  const requestData = requests.state.data ? requestsView(requests.state.data) : null;
  const pendingInvites = inviteData?.filter((r) => r.status === 'PENDING').length ?? 0;

  const choices: Choice<TeamTab>[] = tabs.map((value) => ({
    value,
    label:
      value === 'people'
        ? t('team.people', { count: peopleData?.total ?? 0 })
        : value === 'invites'
        ? t('team.invites', { count: pendingInvites })
        : t('team.requests', { count: requestData?.pending.length ?? 0 }),
  }));

  const current = tab === 'people' ? people : tab === 'invites' ? invites : requests;
  const failureText = failure ? errorText(failure) : null;

  function body() {
    if (shopData.state.status === 'failed') {
      const text = errorText(shopData.state.error);
      return (
        <Notice
          tone="danger"
          title={text.title}
          line={text.line}
          action={{ label: t('common.retry'), icon: 'refresh', onPress: shopData.reload }}
          testID="team-access-error"
        />
      );
    }
    if (shopData.state.status === 'loading') {
      return <SkeletonList rows={4} testID="team-loading" />;
    }
    if (!tab) {
      return <Notice tone="info" title={t('team.notAllowed')} testID="team-not-allowed" />;
    }
    if (current.state.status === 'failed') {
      const text = errorText(current.state.error);
      return (
        <Notice
          tone="danger"
          title={text.title}
          line={text.line}
          action={
            text.retry
              ? { label: t('common.retry'), icon: 'refresh', onPress: current.reload }
              : undefined
          }
          testID="team-error"
        />
      );
    }
    if (tab === 'people') {
      if (!peopleData) return <SkeletonList rows={4} testID="team-loading" />;
      if (peopleData.staff.length + peopleData.workers.length === 0) {
        return <EmptyState sentence={t('team.noPeople')} testID="team-empty" />;
      }
      return (
        <>
          <AppText variant="secondary" color="textSecondary" testID="team-people-summary">
            {t('team.peopleSummary', { total: peopleData.total, active: peopleData.active })}
          </AppText>
          {owner ? (
            <AppText variant="secondary" color="textSecondary" testID="team-people-hint">
              {t('member.listHint')}
            </AppText>
          ) : null}
          <ListCard testID="team-people">
            {peopleData.staff.map((p, i) => (
              <ListRow
                key={p.userId}
                label={p.name}
                line={[dotJoin(p.role, p.line), p.active ? '' : t('team.inactive')]
                  .filter(Boolean)
                  .join('\n')}
                lineTone={p.active ? 'secondary' : 'danger'}
                // Parity: the owner opens a person to change their role or what they may open.
                onPress={
                  owner && !p.owner
                    ? () => navigation.navigate('TeamMember', { userId: p.userId })
                    : undefined
                }
                last={i === peopleData.staff.length - 1}
                testID={`team-person-${p.userId}`}
              />
            ))}
          </ListCard>
          {peopleData.workers.length > 0 ? (
            <>
              <AppText variant="heading" accessibilityRole="header">
                {t('team.workers', { count: peopleData.workers.length })}
              </AppText>
              <AppText variant="secondary" color="textSecondary">
                {t('team.workersLine')}
              </AppText>
              <ListCard testID="team-workers">
                {peopleData.workers.map((w, i) => (
                  <ListRow
                    key={w.userId}
                    label={w.name}
                    line={[w.line, w.active ? '' : t('team.inactive')].filter(Boolean).join('\n')}
                    lineTone={w.active ? 'secondary' : 'danger'}
                    last={i === peopleData.workers.length - 1}
                    testID={`team-worker-${w.userId}`}
                  />
                ))}
              </ListCard>
            </>
          ) : null}
        </>
      );
    }
    if (tab === 'invites') {
      if (!inviteData) return <SkeletonList rows={3} testID="team-loading" />;
      if (inviteData.length === 0) {
        return <EmptyState sentence={t('team.noInvites')} testID="team-empty" />;
      }
      return (
        <ListCard testID="team-invites">
          {inviteData.map((row, i) => (
            <ListRow
              key={row.id}
              label={row.who}
              line={row.line}
              trailing={<Chip label={row.statusLabel} tone={INVITE_TONE[row.status]} />}
              trailingBelow
              last={i === inviteData.length - 1}
              testID={`team-invite-${row.id}`}
            />
          ))}
        </ListCard>
      );
    }
    if (!requestData) return <SkeletonList rows={3} testID="team-loading" />;
    if (requestData.pending.length + requestData.done.length === 0) {
      return <EmptyState sentence={t('team.noRequests')} testID="team-empty" />;
    }
    return (
      <>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            action={
              isSeatLimit(failure)
                ? { label: t('team.seePlans'), onPress: () => navigation.navigate('MyPlan') }
                : undefined
            }
            testID="team-decide-error"
          />
        ) : null}
        {requestData.pending.length === 0 ? (
          <EmptyState sentence={t('team.noPending')} testID="team-no-pending" />
        ) : null}
        {requestData.pending.map((r) => (
          <Card key={r.requestId} testID={`team-request-${r.requestId}`}>
            <AppText variant="heading">
              {r.userName?.trim() || r.userEmail || t('common.unnamed')}
            </AppText>
            {r.userName?.trim() && r.userEmail ? (
              <AppText variant="secondary" color="textSecondary">
                {r.userEmail}
              </AppText>
            ) : null}
            {r.message?.trim() ? (
              <AppText color="textSecondary">
                {t('team.requestMessage', { message: r.message.trim() })}
              </AppText>
            ) : null}
            <AppText>{t('team.wantsRole', { role: roleLabel(grantedRole(r)) })}</AppText>
            <AppText variant="secondary" color="textSecondary">
              {t('team.asked', { day: instantLabel(r.createdAt) })}
            </AppText>
            <View
              style={{ flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm }}
            >
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  label={t('team.reject')}
                  onPress={() => setDeciding({ request: r, approve: false })}
                  disabled={busy !== null}
                  testID={`team-request-${r.requestId}-reject`}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={t('team.approve')}
                  icon="check"
                  onPress={() => setDeciding({ request: r, approve: true })}
                  disabled={busy !== null}
                  loading={busy === r.requestId}
                  testID={`team-request-${r.requestId}-approve`}
                />
              </View>
            </View>
          </Card>
        ))}
        {requestData.done.length > 0 ? (
          <AppText variant="heading" accessibilityRole="header">
            {t('team.done')}
          </AppText>
        ) : null}
        {requestData.done.length > 0 ? (
          <ListCard testID="team-done">
            {requestData.done.map((r, i) => (
              <ListRow
                key={r.requestId}
                label={r.userName?.trim() || r.userEmail || t('common.unnamed')}
                line={dotJoin(roleLabel(grantedRole(r)), instantLabel(r.reviewedAt ?? r.createdAt))}
                trailing={
                  <Chip
                    label={r.status === 'APPROVED' ? t('team.approved') : t('team.rejected')}
                    tone={r.status === 'APPROVED' ? 'success' : 'neutral'}
                  />
                }
                last={i === requestData.done.length - 1}
                testID={`team-done-${r.requestId}`}
              />
            ))}
          </ListCard>
        ) : null}
      </>
    );
  }

  const name = deciding
    ? deciding.request.userName?.trim() || deciding.request.userEmail || t('common.unnamed')
    : '';

  return (
    <Screen
      title={t('team.title')}
      onBack={() => navigation.goBack()}
      backTestID="team-back"
      testID="team"
      footer={
        owner ? (
          <PrimaryButton
            label={t('team.inviteSomeone')}
            onPress={() => navigation.navigate('Invite')}
            testID="team-invite"
          />
        ) : undefined
      }
    >
      <RefreshScroll
        refreshing={people.refreshing || invites.refreshing || requests.refreshing}
        onRefresh={() => {
          shopData.state.status === 'failed' ? shopData.reload() : current.reload();
        }}
        testID="team-list"
      >
        {choices.length > 1 ? (
          <ChoiceChips
            choices={choices}
            value={tab}
            onChange={setChosen}
            label={t('team.title')}
            layout="fill"
            testID="team-tabs"
          />
        ) : null}
        {body()}
      </RefreshScroll>

      <ConfirmSheet
        visible={deciding !== null}
        question={
          deciding?.approve
            ? t('team.approveQuestion', {
                name,
                role: roleLabel(grantedRole(deciding.request)),
              })
            : t('team.rejectQuestion', { name })
        }
        explanation={
          deciding?.approve
            ? t(ROLE_EXPLAIN[grantedRole(deciding.request)] ?? 'team.approveExplainOther')
            : t('team.rejectExplain')
        }
        confirmLabel={deciding?.approve ? t('team.approve') : t('team.reject')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => deciding && void decide(deciding.request, deciding.approve)}
        onCancel={() => setDeciding(null)}
        testID="team-decide-sheet"
      />
    </Screen>
  );
}

/** What approving gives, per role (`RbacService.defaultModulesForRole`). */
const ROLE_EXPLAIN: Partial<Record<string, StringId>> = {
  ADMIN: 'team.approveExplainAdmin',
  MANAGER: 'team.approveExplainManager',
  CASHIER: 'team.approveExplainCashier',
};
