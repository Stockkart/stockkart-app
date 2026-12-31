/**
 * Home: today's sales at a glance and the way to everything else. From `GET /dashboard` (the web
 * dashboard's numbers): sales, bills and average bill today with the change from yesterday; then
 * the shortcuts (up to eight pages the user chose, one tap from Home; "Edit" opens the chooser);
 * the last seven days as bars (tap a day for its amount); and the products running low, with "See
 * all" to Low stock. The icon at the top right opens Profile. Pull to refresh.
 */
import { RefreshControl, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  EmptyState,
  IconButton,
  ListCard,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SkeletonBlock,
  Skeleton,
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { defaultShortcuts, MAX_SHORTCUTS, type PhoneEntry } from '../featureMap';
import { PageGrid, PageTile } from '../more/PageTile';
import { openEntry, useMenu } from '../more/useMenu';
import { dashboardView } from './dashboardView';
import { readShortcuts, shownShortcuts } from './shortcutStore';
import { WeekChart } from './WeekChart';

/** How many low-stock rows Home shows; "See all" opens the rest (Low stock). */
const LOW_STOCK_ROWS = 5;

const PROFILE_ICON = 24;

export function HomeScreen() {
  const { client, drafts } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, refreshing, reload } = useLoad(() => client.dashboard(), [client, shop.shopId]);
  const view = state.data ? dashboardView(state.data) : null;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  // Shortcuts: the user's saved choice (read again when Home comes back from the chooser), cut to
  // what this user can open. Nothing is drawn until the choice has been read, so the usual set
  // never flashes before the user's own.
  const menu = useMenu();
  const saved = useLoad(() => readShortcuts(drafts, shop.shopId), [drafts, shop.shopId]);
  useFocusReload(saved.reload);
  const byId = new Map(menu.entries.map((entry) => [entry.id, entry]));
  const shortcuts: PhoneEntry[] =
    saved.state.status === 'loading' && saved.state.data === null
      ? []
      : shownShortcuts(
          saved.state.data,
          defaultShortcuts(shop.verticalId),
          (id) => byId.has(id),
          MAX_SHORTCUTS,
        ).flatMap((id) => byId.get(id) ?? []);
  const lowStockOpens = byId.has('lowStock');
  /** A link at the end of a heading row: as wide as its word, flush with the screen edge. */
  const linkStyle = {
    width: 'auto',
    paddingLeft: tokens.space.md,
    paddingRight: 0,
  } as const;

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
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="secondary" color="textSecondary">
            {t('home.today')}
          </AppText>
          <AppText variant="title" accessibilityRole="header">
            {shop.shopName}
          </AppText>
        </View>
        <View style={{ marginRight: -tokens.space.sm, marginTop: -tokens.space.xs }}>
          <IconButton
            icon="person"
            label={t('account.title')}
            onPress={() => navigation.navigate('Profile')}
            size={PROFILE_ICON}
            testID="home-profile"
          />
        </View>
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
          <View style={{ flexDirection: 'row', marginTop: tokens.space.md, gap: tokens.space.md }}>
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
      ) : state.status === 'loading' ? (
        <Skeleton testID="home-skeleton">
          <SkeletonBlock width="100%" height={180} />
        </Skeleton>
      ) : null}

      {saved.state.status === 'loading' && saved.state.data === null ? null : (
        <View style={{ gap: tokens.space.xs }} testID="home-shortcuts">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
            <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
              {t('home.shortcuts')}
            </AppText>
            <TextButton
              link
              label={t('home.editShortcuts')}
              accessibilityLabel={t('home.editShortcutsLabel')}
              onPress={() => navigation.navigate('EditShortcuts')}
              style={linkStyle}
              testID="home-shortcuts-edit"
            />
          </View>
          {shortcuts.length === 0 ? (
            <EmptyState sentence={t('home.noShortcuts')} testID="home-no-shortcuts" />
          ) : (
            <Card style={{ padding: tokens.space.xs }}>
              <PageGrid>
                {shortcuts.map((entry) => (
                  <PageTile
                    key={entry.id}
                    icon={entry.icon}
                    label={t(entry.short ?? entry.label)}
                    accessibilityLabel={t(entry.label)}
                    columns={4}
                    onPress={() => openEntry(navigation, entry)}
                    testID={`home-shortcut-${entry.id}`}
                  />
                ))}
              </PageGrid>
            </Card>
          )}
        </View>
      )}

      {view ? (
        <>
          {view.week.length > 0 ? (
            <Card testID="home-week">
              <AppText variant="heading" style={{ marginBottom: tokens.space.sm }}>
                {t('home.lastSevenDays')}
              </AppText>
              <WeekChart
                days={view.week}
                accessibilityLabel={t('home.weekChart', { days: view.weekSummary })}
                testID="home-chart"
              />
            </Card>
          ) : null}

          {view.periods.length > 0 ? (
            <Card testID="home-periods">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.md }}>
                {view.periods.map((period) => (
                  <View key={period.key} style={{ flexGrow: 1, minWidth: 96 }}>
                    <AppText variant="secondary" color="textSecondary">
                      {period.label}
                    </AppText>
                    <AppText testID={`home-period-${period.key}`}>{period.value}</AppText>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
            <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
              {t('home.lowStock', { count: view.lowStockCount })}
            </AppText>
            {lowStockOpens && view.lowStock.length > 0 ? (
              <TextButton
                link
                label={t('home.seeAll')}
                accessibilityLabel={t('home.seeAllLowStock')}
                onPress={() => navigation.navigate('LowStock')}
                style={linkStyle}
                testID="home-low-stock-all"
              />
            ) : null}
          </View>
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

          {view.shopNumbers.length > 0 ? (
            <>
              <AppText variant="heading" accessibilityRole="header">
                {t('home.shopNumbers')}
              </AppText>
              <ListCard testID="home-numbers">
                {view.shopNumbers.map((row, i, rows) => (
                  <ListRow
                    key={row.key}
                    label={row.label}
                    trailing={
                      <AppText
                        color="textSecondary"
                        align="right"
                        testID={`home-number-${row.key}`}
                      >
                        {row.value}
                      </AppText>
                    }
                    last={i === rows.length - 1}
                    testID={`home-number-row-${row.key}`}
                  />
                ))}
              </ListCard>
            </>
          ) : null}
        </>
      ) : state.status === 'loading' ? (
        <SkeletonList rows={3} />
      ) : null}
    </ScrollView>
  );
}
