/**
 * The shortcut chooser, opened from "Edit" on Home: which pages (up to eight) sit on Home, and in
 * what order. The top card is Home's row as it will look; below it is every page the user can
 * open, in the Menu's groups. A tap adds a page at the end or takes it off, and is saved at once
 * on the phone for this shop (`shortcutStore`), so there is nothing to lose by leaving. To move a
 * page later in the row, take it off and add it again. "Use the usual set" forgets the choice.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { defaultShortcuts, MAX_SHORTCUTS, type PhoneEntry } from '../featureMap';
import { PageGrid, PageTile } from '../more/PageTile';
import { useMenu } from '../more/useMenu';
import {
  clearShortcuts,
  readShortcuts,
  shownShortcuts,
  toggleShortcut,
  writeShortcuts,
} from './shortcutStore';

export function EditShortcutsScreen() {
  const { drafts } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const menu = useMenu();
  /** `undefined` until the saved choice has been read; `null` = the usual set. */
  const [saved, setSaved] = useState<string[] | null | undefined>(undefined);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let live = true;
    void readShortcuts(drafts, shop.shopId).then((ids) => {
      if (live) setSaved(ids);
    });
    return () => {
      live = false;
    };
  }, [drafts, shop.shopId]);

  const byId = new Map(menu.entries.map((entry) => [entry.id, entry]));
  const chosen =
    saved === undefined
      ? []
      : shownShortcuts(
          saved,
          defaultShortcuts(shop.verticalId),
          (id) => byId.has(id),
          MAX_SHORTCUTS,
        );

  const toggle = (id: string) => {
    const next = toggleShortcut(chosen, id, MAX_SHORTCUTS);
    setFull(next.full);
    if (next.full) return;
    // Pages chosen earlier that this user cannot open now stay saved, after the ones shown.
    const hidden = (saved ?? []).filter((have) => !byId.has(have) && !next.ids.includes(have));
    const ids = [...next.ids, ...hidden];
    setSaved(ids);
    void writeShortcuts(drafts, shop.shopId, ids).catch((error: unknown) =>
      console.warn('[shortcuts] write', error),
    );
  };
  const reset = () => {
    setFull(false);
    setSaved(null);
    void clearShortcuts(drafts, shop.shopId).catch((error: unknown) =>
      console.warn('[shortcuts] clear', error),
    );
  };

  const tile = (entry: PhoneEntry, columns: 3 | 4, prefix: string) => {
    const on = chosen.includes(entry.id);
    return (
      <PageTile
        key={entry.id}
        icon={entry.icon}
        label={t(columns === 4 ? entry.short ?? entry.label : entry.label)}
        accessibilityLabel={t(on ? 'shortcuts.remove' : 'shortcuts.add', {
          page: t(entry.label),
        })}
        columns={columns}
        selected={on}
        onPress={() => toggle(entry.id)}
        testID={`${prefix}-${entry.id}`}
      />
    );
  };
  const ungrouped = menu.entries.filter((entry) => entry.group === undefined);

  return (
    <Screen
      title={t('shortcuts.title')}
      scroll
      onBack={() => navigation.goBack()}
      backTestID="shortcuts-back"
      footer={
        <PrimaryButton
          label={t('common.done')}
          onPress={() => navigation.goBack()}
          testID="shortcuts-done"
        />
      }
      testID="shortcuts"
    >
      {saved === undefined ? (
        <SkeletonList rows={4} testID="shortcuts-loading" />
      ) : (
        <View style={{ gap: tokens.space.md }}>
          <AppText color="textSecondary">{t('shortcuts.intro', { max: MAX_SHORTCUTS })}</AppText>

          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="heading" accessibilityRole="header" testID="shortcuts-count">
              {t('shortcuts.onHome', { count: chosen.length, max: MAX_SHORTCUTS })}
            </AppText>
            {chosen.length === 0 ? (
              <AppText color="textSecondary" testID="shortcuts-none">
                {t('shortcuts.none')}
              </AppText>
            ) : (
              <Card style={{ padding: tokens.space.xs }} testID="shortcuts-chosen">
                <PageGrid>
                  {chosen.flatMap((id) => {
                    const entry = byId.get(id);
                    return entry ? [tile(entry, 4, 'shortcuts-chosen')] : [];
                  })}
                </PageGrid>
              </Card>
            )}
            {full ? (
              <Notice
                tone="info"
                title={t('shortcuts.full', { max: MAX_SHORTCUTS })}
                testID="shortcuts-full"
              />
            ) : null}
          </View>

          {menu.groups.map((group) => (
            <View key={group.id} style={{ gap: tokens.space.sm }}>
              <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
                {t(group.label)}
              </AppText>
              <Card style={{ padding: tokens.space.sm }}>
                <PageGrid>
                  {group.entries.map((entry) => tile(entry, 3, 'shortcuts-page'))}
                </PageGrid>
              </Card>
            </View>
          ))}
          {ungrouped.length > 0 ? (
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
                {t('more.title')}
              </AppText>
              <Card style={{ padding: tokens.space.sm }}>
                <PageGrid>{ungrouped.map((entry) => tile(entry, 3, 'shortcuts-page'))}</PageGrid>
              </Card>
            </View>
          ) : null}

          {saved !== null ? (
            <TextButton
              link
              label={t('shortcuts.reset')}
              onPress={reset}
              testID="shortcuts-reset"
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
