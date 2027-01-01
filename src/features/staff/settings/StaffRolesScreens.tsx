/**
 * Who can do what in HR (the desktop's role grid and its per-person "Customise"): the owner's row
 * is fixed, each of Admin, Manager and Cashier opens a screen of switches grouped by HR page, and
 * one person can be given their own access instead of their role's. Owner only, like the server
 * (`RolePermissionService.requireOwner`): nobody else is shown the row or sends the calls.
 * Switching a permission on also switches on what it needs; a needed one cannot be switched off.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { HrPermission, ShopMember } from '../../../api/contracts';
import type { HrGridRole, HrRoleGrid } from '../../../api/staffSettingsCalls';
import { useServices, useShop } from '../../../app/services';
import { useShopData } from '../../../app/shopData';
import {
  AppText,
  BottomSheet,
  Card,
  DangerButton,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  alsoAllows,
  GRID_PERMISSIONS,
  GRID_ROLES,
  isGridRole,
  lockedPermissions,
  neededBy,
  PERMISSION_GROUPS,
  permissionLabel,
  roleLabel,
  rowLine,
  rowOf,
  togglePermission,
} from './hrPermissions';
import { Hint, SwitchCard, SwitchRow } from './settingsKit';

/** The signed-in user owns this shop (the only login the role grid is for). */
function useIsOwner(): boolean {
  const shopData = useShopData();
  return shopData.state.status === 'ready' && shopData.state.data.access.owner === true;
}

const memberName = (m: ShopMember | undefined) => m?.name?.trim() || m?.email || null;

export function StaffRolesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const owner = useIsOwner();
  const { state, reload, refreshing } = useLoad(
    () =>
      owner
        ? Promise.all([client.hrRoleGrid(), client.shopMembers().catch(() => [] as ShopMember[])])
        : Promise.resolve(null),
    [client, shop.shopId, owner],
  );
  const [choosing, setChoosing] = useState(false);
  useFocusReload(reload);
  const grid = state.data?.[0] ?? null;
  const people = state.data?.[1] ?? [];
  // A server older than per-person permissions sends no `members`: that part is left out.
  const perPerson = grid?.members != null;
  const own = grid?.members ?? [];
  const byId = new Map(people.map((m) => [m.userId, m]));
  // People who can be given their own access: an active Admin, Manager or Cashier without it.
  const candidates = people.filter(
    (m) => m.active && isGridRole(m.role) && !own.some((o) => o.userId === m.userId),
  );

  return (
    <StaffScreen
      title={t('staffRoles.title')}
      area="settings"
      testID="roles"
      refreshing={refreshing}
      onRefresh={owner ? reload : undefined}
    >
      {() =>
        !owner ? (
          <Notice tone="info" title={t('staffRoles.ownerOnly')} testID="roles-owner-only" />
        ) : state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="roles-error" />
        ) : !grid ? (
          <SkeletonList rows={4} testID="roles-loading" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <Hint>{t('staffRoles.lead')}</Hint>
            <ListCard testID="roles-list">
              <ListRow
                icon="verified"
                label={t('staffRoles.owner')}
                line={t('staffRoles.ownerLine')}
                testID="roles-owner"
              />
              {GRID_ROLES.map((role, i) => (
                <ListRow
                  key={role}
                  icon="roles"
                  label={roleLabel(role)}
                  line={rowLine(grid.roles[role] ?? [])}
                  onPress={() => navigation.navigate('StaffRolePermissions', { role })}
                  last={i === GRID_ROLES.length - 1}
                  testID={`roles-${role}`}
                />
              ))}
            </ListCard>

            {perPerson ? (
              <>
                <AppText variant="heading">{t('staffRoles.people')}</AppText>
                <Hint>{t('staffRoles.peopleLead')}</Hint>
              </>
            ) : null}
            {own.length > 0 ? (
              <ListCard testID="roles-members">
                {own.map((m, i) => (
                  <ListRow
                    key={m.userId}
                    icon="person"
                    label={memberName(byId.get(m.userId)) ?? t('staffRoles.unknownPerson')}
                    line={dotJoin(roleLabel(m.role), rowLine(m.permissions))}
                    onPress={() =>
                      navigation.navigate('StaffRolePermissions', {
                        role: m.role,
                        userId: m.userId,
                        name: memberName(byId.get(m.userId)) ?? t('staffRoles.unknownPerson'),
                      })
                    }
                    last={i === own.length - 1}
                    testID={`roles-member-${m.userId}`}
                  />
                ))}
              </ListCard>
            ) : null}
            {!perPerson ? null : candidates.length > 0 ? (
              <ListCard>
                <ListRow
                  icon="plus"
                  label={t('staffRoles.choosePerson')}
                  line={t('staffRoles.choosePersonLine')}
                  onPress={() => setChoosing(true)}
                  last
                  testID="roles-choose"
                />
              </ListCard>
            ) : own.length === 0 ? (
              <Hint>{t('staffRoles.nobody')}</Hint>
            ) : null}

            <BottomSheet
              visible={choosing}
              closeLabel={t('common.cancel')}
              onClose={() => setChoosing(false)}
              title={t('staffRoles.choosePerson')}
              testID="roles-choose-sheet"
            >
              <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
                {candidates.map((m, i) => (
                  <ListRow
                    key={m.userId}
                    label={memberName(m) ?? t('common.unnamed')}
                    line={isGridRole(m.role) ? roleLabel(m.role) : undefined}
                    onPress={() => {
                      setChoosing(false);
                      if (isGridRole(m.role))
                        navigation.navigate('StaffRolePermissions', {
                          role: m.role,
                          userId: m.userId,
                          name: memberName(m) ?? t('common.unnamed'),
                        });
                    }}
                    last={i === candidates.length - 1}
                    testID={`roles-choose-${m.userId}`}
                  />
                ))}
              </ScrollView>
            </BottomSheet>
          </View>
        )
      }
    </StaffScreen>
  );
}

export function StaffRolePermissionsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffRolePermissions'>>();
  const { role, userId, name } = route.params;
  const { tokens } = useTheme();
  const owner = useIsOwner();
  const { state, reload } = useLoad(
    () => (owner ? client.hrRoleGrid() : Promise.resolve<HrRoleGrid | null>(null)),
    [client, shop.shopId, owner],
  );
  const [row, setRow] = useState<HrPermission[] | null>(null);
  const [own, setOwn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const started = useRef(false);
  const grid = state.data;

  useEffect(() => {
    if (!grid || started.current) return;
    started.current = true;
    const stored = rowOf(grid, role, userId);
    setRow(stored.row);
    setOwn(stored.own);
  }, [grid, role, userId]);

  async function send(action: () => Promise<unknown>) {
    if (saving) return;
    setSaving(true);
    setFailure(null);
    try {
      await action();
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  function save() {
    if (!row) return;
    const knownPermissions = [...GRID_PERMISSIONS];
    void send(() =>
      userId
        ? client.saveHrMemberPermissions(userId, { permissions: row, knownPermissions })
        : client.saveHrRoleGrid({
            roles: { [role]: row } as Partial<Record<HrGridRole, HrPermission[]>>,
            knownPermissions,
          }),
    );
  }

  const requires = grid?.requires ?? {};
  const locked = row ? lockedPermissions(row, requires) : new Set<HrPermission>();
  const roleName = roleLabel(role);

  return (
    <StaffScreen
      title={userId ? t('staffRoles.personTitle') : t('staffRoles.roleTitle')}
      area="settings"
      testID="role-permissions"
      footer={() =>
        owner && row ? (
          <PrimaryButton
            label={t('staffRoles.save')}
            onPress={save}
            loading={saving}
            disabled={saving}
            testID="role-permissions-save"
          />
        ) : null
      }
    >
      {() =>
        !owner ? (
          <Notice
            tone="info"
            title={t('staffRoles.ownerOnly')}
            testID="role-permissions-owner-only"
          />
        ) : state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="role-permissions-error" />
        ) : !row ? (
          <SkeletonList rows={6} testID="role-permissions-loading" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="role-permissions-save-error" />
            <Card testID="role-permissions-who">
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="heading">{userId ? name ?? roleName : roleName}</AppText>
                <AppText color="textSecondary">
                  {!userId
                    ? t('staffRoles.roleLine', { role: roleName })
                    : own
                    ? t('staffRoles.ownLine', { role: roleName })
                    : t('staffRoles.sameLine', { role: roleName })}
                </AppText>
              </View>
            </Card>
            {PERMISSION_GROUPS.map((group) => (
              <View key={group.title} style={{ gap: tokens.space.sm }}>
                <AppText variant="heading">{t(group.title)}</AppText>
                <SwitchCard>
                  {group.permissions.map((permission, i) => (
                    <SwitchRow
                      key={permission}
                      label={permissionLabel(permission)}
                      line={
                        locked.has(permission)
                          ? neededBy(permission, row, requires)
                          : alsoAllows(permission, requires)
                      }
                      value={row.includes(permission)}
                      onChange={(on) => setRow(togglePermission(row, permission, on, requires))}
                      disabled={saving}
                      locked={locked.has(permission)}
                      last={i === group.permissions.length - 1}
                      testID={`role-permissions-${permission}`}
                    />
                  ))}
                </SwitchCard>
              </View>
            ))}
            <Hint>{t('staffRoles.foot')}</Hint>
            {userId && own ? (
              <DangerButton
                label={t('staffRoles.reset', { role: roleName })}
                question={t('staffRoles.resetQuestion', { role: roleName })}
                explanation={t('staffRoles.resetExplanation')}
                cancelLabel={t('common.cancel')}
                onConfirm={() => void send(() => client.resetHrMemberPermissions(userId))}
                disabled={saving}
                testID="role-permissions-reset"
              />
            ) : null}
          </View>
        )
      }
    </StaffScreen>
  );
}
