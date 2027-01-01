/**
 * Staff: the one HR entry on the phone. A row per area this login may open (`staffAccess.ts`),
 * each with a short line from the server (people in today, requests waiting, active people). An
 * area whose plan feature is missing under plan enforcement shows a lock line and still opens, so
 * the server's own refusal explains it. Set-up work stays on the computer (the rows at the end).
 */
import { useNavigation } from '@react-navigation/native';
import { View } from 'react-native';

import type { ShopEntitlements } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import { AppText, ListCard, ListRow, type IconName } from '../../components';
import { t, type StringId } from '../../i18n';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { loadRequests } from './requestsLoad';
import { planLocked, STAFF_AREAS, type StaffArea, type StaffGate } from './staffAccess';
import { StaffScreen, useStaffGate } from './staffKit';
import { registerRows, todayCounts } from './today';

type AreaScreen =
  | 'StaffToday'
  | 'StaffRequests'
  | 'StaffPeople'
  | 'StaffSalaries'
  | 'StaffAdvances'
  | 'StaffNotices'
  | 'StaffSettings';

const AREA: Record<StaffArea, { label: StringId; icon: IconName; screen: AreaScreen }> = {
  today: { label: 'staff.today', icon: 'clock', screen: 'StaffToday' },
  requests: { label: 'staff.requests', icon: 'inbox', screen: 'StaffRequests' },
  people: { label: 'staff.people', icon: 'staff', screen: 'StaffPeople' },
  salaries: { label: 'staff.salaries', icon: 'salary', screen: 'StaffSalaries' },
  advances: { label: 'staff.advances', icon: 'payment', screen: 'StaffAdvances' },
  notices: { label: 'staff.notices', icon: 'notice', screen: 'StaffNotices' },
  settings: { label: 'staff.settings', icon: 'settings', screen: 'StaffSettings' },
};

interface HubLines {
  entitlements: ShopEntitlements | null;
  today: string | null;
  requests: string | null;
  people: string | null;
}

async function hubLines(
  client: ReturnType<typeof useServices>['client'],
  gate: StaffGate,
): Promise<HubLines> {
  const quiet = <T,>(p: Promise<T>) => p.catch(() => null);
  const [entitlements, daily, requests, people] = await Promise.all([
    quiet(client.planEntitlements()),
    gate.sees('today') ? quiet(client.attendanceDaily()) : null,
    gate.sees('requests') ? quiet(loadRequests(client, gate)) : null,
    gate.sees('people') ? quiet(client.employees({ status: 'ACTIVE', size: 1 })) : null,
  ]);
  const counts = daily ? todayCounts(registerRows(daily.rows)) : null;
  return {
    entitlements,
    today: counts ? t('staff.todayLine', { in: counts.IN, notMarked: counts.NOT_IN }) : null,
    requests: requests
      ? requests.waiting > 0
        ? t('staff.requestsWaiting', { count: requests.waiting })
        : t('staff.requestsNone')
      : null,
    people: people ? t('staff.peopleLine', { count: people.page.totalItems }) : null,
  };
}

export function StaffHomeScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const access = useStaffGate();
  const gate = access.status === 'ready' ? access.gate : null;
  const { state, refreshing, reload } = useLoad(
    () => (gate ? hubLines(client, gate) : Promise.resolve(null)),
    [client, shop.shopId, gate !== null],
  );
  useFocusReload(reload);
  const lines = state.data;
  const { tokens } = useTheme();

  return (
    <StaffScreen
      title={t('staff.title')}
      area={null}
      testID="staff-home"
      refreshing={refreshing}
      onRefresh={reload}
    >
      {(g) => {
        const areas = STAFF_AREAS.filter((a) => g.sees(a));
        if (areas.length === 0) {
          return (
            <AppText color="textSecondary" testID="staff-home-none">
              {g.hrOff ? t('staff.hrOff') : t('staff.notAllowed')}
            </AppText>
          );
        }
        return (
          <View style={{ gap: tokens.space.md }}>
            <ListCard testID="staff-home-areas">
              {areas.map((area, i) => {
                const locked = planLocked(area, lines?.entitlements);
                const line = locked
                  ? t('staff.planLocked')
                  : area === 'today'
                  ? lines?.today
                  : area === 'requests'
                  ? lines?.requests
                  : area === 'people'
                  ? lines?.people
                  : null;
                return (
                  <ListRow
                    key={area}
                    icon={locked ? 'lock' : AREA[area].icon}
                    label={t(AREA[area].label)}
                    line={line ?? undefined}
                    onPress={() => navigation.navigate(AREA[area].screen)}
                    last={i === areas.length - 1}
                    testID={`staff-home-${area}`}
                  />
                );
              })}
            </ListCard>
            {g.sees('today') ? (
              <ListCard testID="staff-home-more">
                <ListRow
                  icon="sheet"
                  label={t('staffAttReg.title')}
                  line={t('staff.registerLine')}
                  onPress={() => navigation.navigate('StaffRegister')}
                  testID="staff-home-register"
                />
                <ListRow
                  icon="calendar"
                  label={t('staffAttLeave.title')}
                  line={t('staff.leaveLine')}
                  onPress={() => navigation.navigate('StaffLeave')}
                  last
                  testID="staff-home-leave"
                />
              </ListCard>
            ) : null}
          </View>
        );
      }}
    </StaffScreen>
  );
}
