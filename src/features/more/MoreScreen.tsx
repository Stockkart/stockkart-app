/**
 * Menu (the last tab; its route is still `More`): every page that is not a tab. A search box on
 * top filters the pages in place as you type (by the page's name, its old website name and
 * everyday words, `featureMap.searchMenu`). Below it the pages are icon tiles, three per row,
 * under short groups (Stock, Sales and returns, People…). Each tile carries the screen's own
 * title, and a job with one screen has one tile (Staff, Team). Pages that only open the website
 * sit in one closed "On the computer" group at the bottom. Shop switch, theme and sign out are on
 * the Profile screen (Shop group, and the icon at the top of Home).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  Collapsible,
  EmptyState,
  ListCard,
  ListRow,
  SCREEN_PADDING,
  SearchField,
} from '../../components';
import { t, tn } from '../../i18n';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { entryTestId, searchMenu, webLink, type PhoneEntry, type WebPage } from '../featureMap';
import { PageGrid, PageTile } from './PageTile';
import { openEntry, useMenu } from './useMenu';

export function MoreScreen() {
  const { openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<RootNavigation>();
  const menu = useMenu();
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const found = searching ? searchMenu(menu, query) : null;

  const tile = (entry: PhoneEntry) => (
    <PageTile
      key={entry.id}
      icon={entry.icon}
      label={t(entry.label)}
      columns={3}
      onPress={() => openEntry(navigation, entry)}
      testID={entryTestId(entry)}
    />
  );
  const computerRows = (pages: readonly WebPage[]) => (
    <ListCard>
      {pages.map((page, i) => (
        <ListRow
          key={page.path}
          icon="computer"
          label={t(page.label)}
          line={t('more.opensWebsite')}
          onPress={() => openUrl(webLink(webUrl, page))}
          accessibilityLabel={t('more.openPage', { page: t(page.label) })}
          last={i === pages.length - 1}
          testID={`more-page-${page.path}`}
        />
      ))}
    </ListCard>
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }}
      contentContainerStyle={{
        paddingTop: insets.top + SCREEN_PADDING,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      keyboardShouldPersistTaps="handled"
      testID="more"
    >
      <AppText variant="title" accessibilityRole="header">
        {t('more.title')}
      </AppText>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('more.search')}
        label={t('more.search')}
        clearLabel={t('common.clear')}
        testID="more-search"
      />

      {found ? (
        found.entries.length === 0 && found.computer.length === 0 ? (
          <EmptyState
            icon="search"
            sentence={t('more.noMatch', { query: query.trim() })}
            testID="more-no-match"
          />
        ) : (
          <>
            {found.entries.length > 0 ? (
              <Card style={{ padding: tokens.space.sm }} testID="more-results">
                <PageGrid>{found.entries.map(tile)}</PageGrid>
              </Card>
            ) : null}
            {found.computer.length > 0 ? (
              <View style={{ gap: tokens.space.sm }} testID="more-results-computer">
                <AppText variant="secondary" color="textSecondary">
                  {t('more.onComputer')}
                </AppText>
                {computerRows(found.computer)}
              </View>
            ) : null}
          </>
        )
      ) : (
        <>
          {menu.groups.map((group) => (
            <View key={group.id} style={{ gap: tokens.space.sm }} testID={`more-group-${group.id}`}>
              <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
                {t(group.label)}
              </AppText>
              <Card style={{ padding: tokens.space.sm }}>
                <PageGrid>{group.entries.map(tile)}</PageGrid>
              </Card>
            </View>
          ))}
          {menu.computer.length > 0 ? (
            <Collapsible
              title={t('more.onComputer')}
              summary={tn('more.onComputerCount', menu.computer.length)}
              testID="more-computer"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('more.onComputerLine')}
                </AppText>
                {computerRows(menu.computer)}
              </View>
            </Collapsible>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
