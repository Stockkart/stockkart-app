/**
 * Home: today's sales at a glance, from `GET /dashboard` (the web dashboard's numbers): sales,
 * bills and average bill today, the change from yesterday, the last seven days as bars, and the
 * products running low (tap one to see its stock). Pull to refresh.
 */
import { RefreshControl, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BarChart,
  Card,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SkeletonBlock,
  Skeleton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dashboardView } from './dashboardView';

/** How many low-stock rows Home shows; the rest are on the web's Inventory Alert page. */
const LOW_STOCK_ROWS = 5;

export function HomeScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, refreshing, reload } = useLoad(() => client.dashboard(), [client, shop.shopId]);
  const view = state.data ? dashboardView(state.data) : null;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }}
      contentContainerStyle={{
        paddingTop: insets.top + SCREEN_PADDING,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={reload}
          colors={[tokens.color.brand]}
          progressBackgroundColor={tokens.color.bgElevated}
        />
      }
      testID="home"
    >
      <View>
        <AppText variant="secondary" color="textSecondary">
          {t('home.today')}
        </AppText>
        <AppText variant="title" accessibilityRole="header">
          {shop.shopName}
        </AppText>
      </View>

      {failure ? (
        <Notice
          tone="danger"
          title={failure.title}
          line={failure.line}
          action={
            failure.retry
              ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
              : undefined
          }
          testID="home-error"
        />
      ) : null}

      {view ? (
        <>
          <Card testID="home-sales">
            <AppText variant="secondary" color="textSecondary">
              {t('home.salesToday')}
            </AppText>
            <AppText variant="display" testID="home-sales-value">
              {view.salesToday}
            </AppText>
            {view.change ? (
              <AppText
                variant="secondary"
                color={
                  view.change.tone === 'success'
                    ? 'success'
                    : view.change.tone === 'danger'
                    ? 'danger'
                    : 'textSecondary'
                }
                testID="home-change"
              >
                {view.change.text}
              </AppText>
            ) : null}
            <View
              style={{ flexDirection: 'row', marginTop: tokens.space.md, gap: tokens.space.md }}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('home.bills')}
                </AppText>
                <AppText variant="heading" testID="home-bills">
                  {view.billsToday}
                </AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('home.averageBill')}
                </AppText>
                <AppText variant="heading" testID="home-average">
                  {view.averageBill}
                </AppText>
              </View>
            </View>
          </Card>

          {view.week.length > 0 ? (
            <Card testID="home-week">
              <AppText variant="heading" style={{ marginBottom: tokens.space.md }}>
                {t('home.lastSevenDays')}
              </AppText>
              <BarChart
                bars={view.week}
                accessibilityLabel={t('home.weekChart', { days: view.weekSummary })}
                testID="home-chart"
              />
            </Card>
          ) : null}

          <AppText variant="heading" accessibilityRole="header">
            {t('home.lowStock', { count: view.lowStockCount })}
          </AppText>
          {view.lowStock.length === 0 ? (
            <EmptyState sentence={t('home.noLowStock')} testID="home-no-low-stock" />
          ) : (
            <ListCard testID="home-low-stock">
              {view.lowStock.slice(0, LOW_STOCK_ROWS).map((item, i, shown) => (
                <ListRow
                  key={item.id}
                  icon="warning"
                  label={item.name}
                  line={item.line}
                  onPress={() => navigation.navigate('ProductDetail', { id: item.id })}
                  last={i === shown.length - 1}
                  testID={`home-low-${item.id}`}
                />
              ))}
            </ListCard>
          )}
        </>
      ) : state.status === 'loading' ? (
        <Skeleton testID="home-skeleton">
          <SkeletonBlock width="100%" height={180} />
          <View style={{ height: tokens.space.md }} />
          <SkeletonBlock width="100%" height={160} />
        </Skeleton>
      ) : null}
      {state.status === 'loading' && !view ? <SkeletonList rows={3} /> : null}
    </ScrollView>
  );
}
