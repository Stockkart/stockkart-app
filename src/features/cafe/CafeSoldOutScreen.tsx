/**
 * Menu on the phone: one switch per dish, On sale / Sold out, saved at once with
 * `PATCH /shops/me/menu/availability` (any staff member may do this; it changes nothing else). The
 * server answers the menu's new revision, kept here so the screen always holds the latest one.
 * Prices, portions, extras and sections are changed on the computer (the whole-menu save), and the
 * screen says so.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import type { MenuItem, ShopMenu } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Chip,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  Screen,
  SearchField,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { webLink } from '../featureMap';

/** The menu with one dish's switch changed and the server's new revision. */
export function withAvailability(
  menu: ShopMenu,
  dishId: string,
  available: boolean,
  revision: number,
): ShopMenu {
  return {
    ...menu,
    revision,
    sections: menu.sections.map((s) => ({
      ...s,
      items: s.items.map((i) => (i.id === dishId ? { ...i, available } : i)),
    })),
  };
}

export function CafeSoldOutScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.menu(), [client]);
  const [menu, setMenu] = useState<ShopMenu | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [query, setQuery] = useState('');
  const shown =
    menu && state.data && (menu.revision ?? 0) >= (state.data.revision ?? 0) ? menu : state.data;

  async function flip(dish: MenuItem) {
    if (saving || !shown) return;
    const available = dish.available === false;
    setSaving(dish.id);
    setFailure(null);
    try {
      const { revision } = await client.setMenuAvailability([{ id: dish.id, available }]);
      setMenu(withAvailability(shown, dish.id, available, revision));
    } catch (error) {
      void actionRefused();
      setFailure(error);
      reload();
    } finally {
      setSaving(null);
    }
  }

  const q = query.trim().toLowerCase();
  const sections = (shown?.sections ?? [])
    .map((s) => ({ ...s, items: s.items.filter((i) => i.name.toLowerCase().includes(q)) }))
    .filter((s) => s.items.length > 0);
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('cafe.soldOut')}
      onBack={() => navigation.goBack()}
      backTestID="soldout-back"
      testID="soldout"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
        keyboardShouldPersistTaps="handled"
      >
        <AppText color="textSecondary">{t('cafe.soldOutIntro')}</AppText>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('cafe.searchDish')}
          label={t('cafe.searchDish')}
          clearLabel={t('common.clear')}
          testID="soldout-search"
        />
        {failureText ? (
          <Notice tone="danger" title={failureText.title} testID="soldout-error" />
        ) : null}
        {state.status === 'failed' && !shown ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="soldout-load-error"
          />
        ) : !shown ? (
          <SkeletonList rows={5} testID="soldout-loading" />
        ) : sections.length === 0 ? (
          <EmptyState
            sentence={shown.sections.length === 0 ? t('cafe.menuEmpty') : t('cafe.menuNoMatch')}
            testID="soldout-empty"
          />
        ) : (
          sections.map((section) => (
            <View key={section.id} style={{ gap: tokens.space.sm }}>
              <AppText variant="secondary" color="textSecondary">
                {section.title}
              </AppText>
              <ListCard>
                {section.items.map((dish, i) => {
                  const off = dish.available === false;
                  return (
                    <ListRow
                      key={dish.id}
                      label={dish.name}
                      line={off ? t('cafe.tapToSell') : t('cafe.tapToSoldOut')}
                      trailing={
                        <Chip
                          label={off ? t('cafe.soldOut') : t('cafe.onSale')}
                          tone={off ? 'danger' : 'success'}
                        />
                      }
                      onPress={() => void flip(dish)}
                      loading={saving === dish.id}
                      accessibilityLabel={t('cafe.switchLabel', {
                        name: dish.name,
                        state: off ? t('cafe.soldOut') : t('cafe.onSale'),
                      })}
                      last={i === section.items.length - 1}
                      testID={`soldout-${dish.id}`}
                    />
                  );
                })}
              </ListCard>
            </View>
          ))
        )}
        <ListCard>
          <ListRow
            icon="computer"
            label={t('cafe.menuOnComputer')}
            line={t('cafe.menuOnComputerLine')}
            onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/menu' }))}
            last
            testID="soldout-computer"
          />
        </ListCard>
      </ScrollView>
    </Screen>
  );
}
