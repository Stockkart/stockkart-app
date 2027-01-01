/**
 * Menu on the phone, as the web's Menu page splits it (`MenuAdminPage.tsx`):
 *
 * - the owner, an admin or a manager (`/shops/me/access` → `stockCorrection.canApprove`, the
 *   server's `hasManagerAccess`, the only people `PUT /shops/me/menu` accepts) get the menu editor
 *   (`menuEdit/MenuEditScreen.tsx`), where sold out is still one tap on each dish;
 * - everyone else gets this list: one switch per dish, On sale / Sold out, saved at once with
 *   `PATCH /shops/me/menu/availability` (any staff member may do this; it changes nothing else).
 *   The server answers the menu's new revision, kept here so the screen always holds the latest.
 *
 * Until the access is known the screen shows a skeleton; if it cannot be read, the sold-out list
 * (what anyone may do).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import type { MenuItem, ShopMenu } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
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
import { MenuEditScreen } from './menuEdit/MenuEditScreen';
import { withAvailability } from './menuEdit/menuOps';
import { confirmAvailability } from './menuEdit/soldOut';

export { withAvailability };

export function CafeSoldOutScreen() {
  const navigation = useNavigation<RootNavigation>();
  const access = useShopData().state;
  if (access.status === 'loading') {
    return (
      <Screen
        title={t('menuEdit.title')}
        onBack={() => navigation.goBack()}
        backTestID="soldout-back"
        testID="soldout"
      >
        <SkeletonList rows={6} testID="soldout-access-loading" />
      </Screen>
    );
  }
  const mayEdit =
    access.status === 'ready' && access.data.access.stockCorrection?.canApprove === true;
  return mayEdit ? <MenuEditScreen /> : <SoldOutList />;
}

function SoldOutList() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.menu(), [client]);
  const [menu, setMenu] = useState<ShopMenu | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notKept, setNotKept] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const shown =
    menu && state.data && (menu.revision ?? 0) >= (state.data.revision ?? 0) ? menu : state.data;

  async function flip(dish: MenuItem) {
    if (saving || !shown) return;
    const available = dish.available === false;
    setSaving(dish.id);
    setFailure(null);
    setNotKept(null);
    try {
      const { revision } = await client.setMenuAvailability([{ id: dish.id, available }]);
      setMenu(withAvailability(shown, dish.id, available, revision));
    } catch (error) {
      void actionRefused();
      setFailure(error);
      reload();
      setSaving(null);
      return;
    }
    // Shown at once. Now make sure the server really has it (`menuEdit/soldOut.ts`): this user
    // cannot save the menu another way, so a switch the server did not keep is said, not shown.
    try {
      const check = await confirmAvailability(
        { load: () => client.menu(), save: null },
        dish.id,
        available,
      );
      setMenu(check.menu);
      if (check.kind === 'notKept') {
        void actionRefused();
        setNotKept(dish.name);
      }
    } catch {
      // The check could not be made (no network): the switch stays as the server answered it.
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
      title={t('menuEdit.title')}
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
        <Notice
          tone="info"
          title={t('cafe.soldOutIntro')}
          line={t('menuEdit.managersOnly')}
          testID="soldout-intro"
        />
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
        {notKept ? (
          <Notice
            tone="danger"
            title={t('menuEdit.notKept', { name: notKept })}
            line={t('menuEdit.notKeptAsk')}
            testID="soldout-not-kept"
          />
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
      </ScrollView>
    </Screen>
  );
}
