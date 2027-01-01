/**
 * The login of one person (the web's Login card): which of the shop's logins this person signs in
 * with. A linked person sees their own attendance, leave and payslips, so linking or unlinking
 * needs VIEW_SALARIES as well as ADD_EDIT_EMPLOYEES (the server's rule); without it the screen
 * only says whether a login is linked. Pick a login (or "Not linked"), then Save. A login already
 * linked to someone else is not offered, and a member's own login only to the owner. Linking a
 * login to a person with no designation fills it from the login's role, as the desktop does.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useSession } from '../../../app/services';
import { useShopData } from '../../../app/shopData';
import {
  AppText,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { LoadFailed } from '../staffKit';
import { loginName, loginsFor, roleLabel } from './logins';
import { PersonTopic, usePerson } from './personKit';

export function StaffPersonLoginScreen() {
  const { client } = useServices();
  const session = useSession();
  const shopData = useShopData();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonLogin'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const logins = useLoad(() => client.linkableLogins(), [client]);
  /** `undefined` until a row is tapped: the stored link then counts as the choice. */
  const [tapped, setPicked] = useState<string | null | undefined>(undefined);
  const employee = person.employee;
  const picked = tapped !== undefined ? tapped : employee ? employee.userId : undefined;
  const currentUserId = 'user' in session ? session.user.userId : null;
  const isOwner = shopData.state.status === 'ready' && Boolean(shopData.state.data.access.owner);

  async function save() {
    if (!employee || picked === undefined || person.saving) return;
    if (picked === employee.userId) {
      navigation.goBack();
      return;
    }
    const login = (logins.state.data ?? []).find((l) => l.userId === picked);
    const designation = !employee.designation?.trim() && login ? roleLabel(login.role) : '';
    const saved = await person.save({
      userId: picked,
      ...(designation ? { designation } : {}),
    });
    if (saved) navigation.goBack();
  }

  return (
    <PersonTopic
      title={t('staffPersonLogin.title')}
      testID="person-login"
      person={person}
      allowed={(gate) => gate.can('ADD_EDIT_EMPLOYEES')}
      footer={(e, gate) =>
        gate.can('VIEW_SALARIES') && e.status === 'ACTIVE' && logins.state.data ? (
          <PrimaryButton
            label={t('staffPersonLogin.save')}
            onPress={() => void save()}
            loading={person.saving}
            disabled={person.saving}
            testID="person-login-save"
          />
        ) : null
      }
    >
      {(e, gate) => {
        const all = logins.state.data ?? [];
        const linked = all.find((l) => l.userId === e.userId);
        const canLink = gate.can('VIEW_SALARIES') && e.status === 'ACTIVE';
        const offered = loginsFor(all, e.id, e.userId, currentUserId, isOwner);
        return (
          <View style={{ gap: tokens.space.md }}>
            <AppText color="textSecondary">{t('staffPersonLogin.about')}</AppText>
            {logins.state.status === 'failed' && !logins.state.data ? (
              <LoadFailed
                error={logins.state.error}
                onRetry={logins.reload}
                testID="person-login-load-error"
              />
            ) : !logins.state.data ? (
              <SkeletonList rows={3} testID="person-login-loading" />
            ) : !canLink ? (
              <>
                <ListCard>
                  <ListRow
                    icon="person"
                    label={
                      e.userId
                        ? t('staffPersonLogin.linkedTo', { name: loginName(linked) })
                        : t('staffPersonLogin.notLinked')
                    }
                    line={roleLabel(linked?.role) || undefined}
                    last
                    testID="person-login-now"
                  />
                </ListCard>
                {e.status === 'ACTIVE' ? (
                  <Notice
                    tone="info"
                    title={t('staffPersonLogin.needsSalaries')}
                    testID="person-login-no-link"
                  />
                ) : null}
              </>
            ) : (
              <ListCard testID="person-login-list">
                <ListRow
                  icon={picked === null ? 'check' : 'unlink'}
                  label={t('staffPersonLogin.notLinked')}
                  line={e.userId ? t('staffPersonLogin.unlinkLine') : undefined}
                  onPress={() => setPicked(null)}
                  testID="person-login-row-none"
                />
                {offered.map((l, i) => (
                  <ListRow
                    key={l.userId}
                    icon={picked === l.userId ? 'check' : 'person'}
                    label={loginName(l)}
                    line={roleLabel(l.role) || undefined}
                    onPress={() => setPicked(l.userId)}
                    accessibilityLabel={
                      picked === l.userId
                        ? t('staffPersonLogin.chosen', { name: loginName(l) })
                        : loginName(l)
                    }
                    last={i === offered.length - 1}
                    testID={`person-login-row-${l.userId}`}
                  />
                ))}
              </ListCard>
            )}
          </View>
        );
      }}
    </PersonTopic>
  );
}
