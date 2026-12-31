/**
 * One person in the shop, for the owner (the web's Access control, one member at a time): the
 * role they have here, with "Change role" (Cashier, Manager or Admin; a confirm names the person
 * and the new role), and the switches for what they may open, saved with one "Save access".
 *
 * Owner only: anyone else is told so and nothing is asked of the server. The owner's own access,
 * the viewer's own row, Team app logins and people who are switched off show why they cannot be
 * changed. Per-field product editing, HR permissions per person and removing a person stay off
 * the phone (see `memberView.ts`).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { GivableRole, MemberModules } from '../../api/setupContracts';
import { useServices, useSession } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ConfirmSheet,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { instantLabel } from '../../lib/instant';
import { dotJoin } from '../../lib/text';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { roleLabel } from '../more/roles';
import {
  isOwnerViewer,
  lockedReason,
  memberName,
  moduleRows,
  modulesChanged,
  modulesOf,
  roleChoices,
  roleQuestion,
} from './memberView';
import { OnOffRow } from './OnOffRow';
import { ROLE_LINE } from './teamView';

export function TeamMemberScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'TeamMember'>>();
  const { client } = useServices();
  const session = useSession();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const { userId } = route.params;
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const owner = isOwnerViewer(access);
  const viewerId = session.phase === 'ready' ? session.user.userId : null;
  const admin = useLoad(
    () => (owner ? client.accessAdmin() : Promise.resolve(null)),
    [client, owner],
  );
  const member = admin.state.data?.members.find((m) => m.userId === userId) ?? null;
  const editMode = admin.state.data?.productSearchEditMode ?? 'FULL_EDIT';

  // The switches as the user has set them; null until one is touched, and again after a reload.
  const [edits, setEdits] = useState<Required<MemberModules> | null>(null);
  useEffect(() => {
    setEdits(null);
  }, [member]);

  const [rolePick, setRolePick] = useState(false);
  const [roleAsk, setRoleAsk] = useState<GivableRole | null>(null);
  const [busy, setBusy] = useState<null | 'role' | 'access'>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const locked = member ? lockedReason(member, viewerId) : null;
  const saved = member ? modulesOf(member) : null;
  const draft = edits ?? saved;
  const changed = draft && saved ? modulesChanged(draft, saved) : false;

  async function changeRole(role: GivableRole) {
    setRoleAsk(null);
    if (!member || locked || busy) return;
    setBusy('role');
    setFailure(null);
    setNotice(null);
    try {
      await client.changeMemberRole(member.userId, role);
      setNotice(t('member.roleChanged', { name: memberName(member), role: roleLabel(role) }));
      admin.reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function saveAccess() {
    if (!member || !draft || locked || busy) return;
    setNotice(null);
    if (!changed) {
      setNotice(t('member.nothingChanged'));
      return;
    }
    setBusy('access');
    setFailure(null);
    try {
      await client.saveMemberModules(member.userId, draft);
      setNotice(t('member.accessSaved', { name: memberName(member) }));
      admin.reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const back = () => navigation.goBack();
  const failureText = failure
    ? errorText(failure)
    : admin.state.status === 'failed'
    ? errorText(admin.state.error)
    : null;

  function body() {
    if (shopData.state.status === 'loading') return <SkeletonList rows={4} />;
    if (!owner) {
      return <Notice tone="info" title={t('member.ownerOnly')} testID="member-owner-only" />;
    }
    if (admin.state.status === 'loading' && !member) {
      return <SkeletonList rows={5} testID="member-loading" />;
    }
    if (!member) {
      return failureText ? null : (
        <Notice tone="warning" title={t('member.gone')} testID="member-gone" />
      );
    }
    const rows = moduleRows(editMode);
    return (
      <>
        <Card testID="member-card">
          <AppText variant="heading" testID="member-name">
            {memberName(member)}
          </AppText>
          {member.name?.trim() && member.email ? (
            <AppText variant="secondary" color="textSecondary">
              {member.email}
            </AppText>
          ) : null}
          <AppText variant="secondary" color="textSecondary" testID="member-role-line">
            {dotJoin(
              roleLabel(String(member.role)),
              member.joinedAt ? t('member.joined', { day: instantLabel(member.joinedAt) }) : null,
              member.active ? null : t('team.inactive'),
            )}
          </AppText>
        </Card>
        {locked ? (
          <Notice tone="info" title={locked} testID="member-locked" />
        ) : (
          <>
            <ListCard>
              <ListRow
                icon="team"
                label={t('member.changeRole')}
                line={t('member.changeRoleLine')}
                trailing={
                  <AppText color="textSecondary" align="right" testID="member-role">
                    {roleLabel(String(member.role))}
                  </AppText>
                }
                onPress={() => setRolePick(true)}
                loading={busy === 'role'}
                disabled={busy !== null}
                last
                testID="member-change-role"
              />
            </ListCard>
            <View style={{ gap: tokens.space.xs }}>
              <AppText variant="heading" accessibilityRole="header">
                {t('member.accessHeading')}
              </AppText>
              <AppText variant="secondary" color="textSecondary">
                {t('member.accessLine')}
              </AppText>
            </View>
            <Card flush testID="member-modules">
              {rows.map((row, i) => (
                <OnOffRow
                  key={row.key}
                  label={row.label}
                  line={row.line}
                  value={draft?.[row.key] === true}
                  onChange={(value) => {
                    if (draft) setEdits({ ...draft, [row.key]: value });
                  }}
                  disabled={busy !== null}
                  last={i === rows.length - 1}
                  testID={`member-module-${row.key}`}
                />
              ))}
            </Card>
            <AppText variant="secondary" color="textSecondary" testID="member-computer-note">
              {editMode === 'PERMISSION_BASED'
                ? t('member.computerFields')
                : t('member.computerNote')}
            </AppText>
          </>
        )}
      </>
    );
  }

  return (
    <Screen
      title={t('member.title')}
      onBack={back}
      backTestID="member-back"
      scroll
      testID="member"
      footer={
        owner && member && !locked ? (
          <PrimaryButton
            label={t('member.saveAccess')}
            onPress={() => void saveAccess()}
            loading={busy === 'access'}
            testID="member-save"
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
              admin.state.status === 'failed'
                ? { label: t('common.retry'), icon: 'refresh', onPress: admin.reload }
                : undefined
            }
            testID="member-error"
          />
        ) : null}
        {notice ? <Notice tone="success" title={notice} testID="member-notice" /> : null}
        {body()}
      </View>
      {member ? (
        <>
          <OptionSheet
            visible={rolePick}
            title={t('member.changeRole')}
            options={roleChoices(member).map((role) => ({
              value: role,
              label: roleLabel(role),
              line: t(ROLE_LINE[role]),
            }))}
            value={null}
            onPick={(role) => {
              setRolePick(false);
              setRoleAsk(role as GivableRole);
            }}
            onCancel={() => setRolePick(false)}
            testID="member-role-sheet"
          />
          <ConfirmSheet
            visible={roleAsk !== null}
            question={roleAsk ? roleQuestion(member, roleAsk) : ''}
            explanation={roleAsk ? t(ROLE_LINE[roleAsk]) : undefined}
            confirmLabel={roleAsk ? t('member.roleConfirm', { role: roleLabel(roleAsk) }) : ''}
            cancelLabel={t('common.cancel')}
            onConfirm={() => roleAsk && void changeRole(roleAsk)}
            onCancel={() => setRoleAsk(null)}
            testID="member-role-confirm"
          />
        </>
      ) : null}
    </Screen>
  );
}
