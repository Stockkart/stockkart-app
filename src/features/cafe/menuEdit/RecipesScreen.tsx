/**
 * Recipes (web `CafeRecipesPage.tsx`): what one plate of each dish, portion and extra option takes
 * off ingredient stock. Every slot of the menu in menu order with its state (Recipe set / Missing
 * recipe / No ingredients to track), a "Missing recipe" filter with the server's count, and the
 * server's suggestions (accept or ignore one recipe line at a time: `RecipeSuggestionsPanel.tsx`).
 *
 * Owner, admin or manager only on the server (`CafeRecipeService.requireManager`, 403), so nobody
 * else gets a call made for them: they read why. Suggestions read 90 days of counts and sales, so
 * they load only when their chip is picked.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type {
  CafeRecipeSuggestion,
  CafeRecipeSuggestionLine,
} from '../../../api/cafeMenuContracts';
import { useServices } from '../../../app/services';
import { useShopData } from '../../../app/shopData';
import {
  AppText,
  Card,
  Chip,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  RefreshScroll,
  Screen,
  SecondaryButton,
  SkeletonList,
  type Choice,
  type NoticeTone,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import {
  acceptedText,
  recipeLinesText,
  recipeSlotLabel,
  recipeStatus,
  suggestionChange,
  suggestionLine,
  suggestionTitle,
} from './recipeView';

type View_ = 'all' | 'missing' | 'suggestions';

interface Banner {
  tone: NoticeTone;
  title: string;
}

export function RecipesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const shopData = useShopData().state;
  const { tokens } = useTheme();
  const [view, setView] = useState<View_>('all');
  const [missingCount, setMissingCount] = useState<number | null>(null);
  const allowed =
    shopData.status === 'ready'
      ? shopData.data.access.stockCorrection?.canApprove === true
      : shopData.status === 'failed'
      ? false
      : null;

  const choices: readonly Choice<View_>[] = [
    { value: 'all', label: t('recipes.all') },
    {
      value: 'missing',
      label:
        missingCount == null
          ? t('recipes.missing')
          : t('recipes.missingCount', { count: missingCount }),
    },
    { value: 'suggestions', label: t('recipes.suggestions') },
  ];

  return (
    <Screen
      title={t('recipes.title')}
      onBack={() => navigation.goBack()}
      backTestID="recipes-back"
      testID="recipes"
    >
      {allowed === null ? (
        <SkeletonList rows={5} testID="recipes-loading" />
      ) : !allowed ? (
        <Notice tone="info" title={t('recipes.managersOnly')} testID="recipes-denied" />
      ) : (
        <View style={{ flex: 1, gap: tokens.space.md }}>
          <ChoiceChips
            choices={choices}
            value={view}
            onChange={setView}
            label={t('recipes.show')}
            layout="scroll"
            testID="recipes-view"
          />
          {view === 'suggestions' ? (
            <Suggestions />
          ) : (
            <RecipeList missingOnly={view === 'missing'} onCount={setMissingCount} />
          )}
        </View>
      )}
    </Screen>
  );
}

function RecipeList({
  missingOnly,
  onCount,
}: {
  missingOnly: boolean;
  onCount: (count: number) => void;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(async () => {
    const list = await client.recipes(missingOnly);
    onCount(list.missingCount);
    return list;
  }, [client, missingOnly]);
  useFocusReload(reload);
  const entries = state.data?.entries ?? [];

  return (
    <RefreshScroll refreshing={refreshing} onRefresh={reload}>
      <View style={{ gap: tokens.space.md }}>
        <AppText color="textSecondary">{t('recipes.intro')}</AppText>
        {state.status === 'failed' && !state.data ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="recipes-load-error"
          />
        ) : !state.data ? (
          <SkeletonList rows={6} testID="recipes-list-loading" />
        ) : entries.length === 0 ? (
          <EmptyState
            icon="count"
            title={missingOnly ? t('recipes.nothingMissing') : t('recipes.noDishes')}
            sentence={missingOnly ? t('recipes.nothingMissingLine') : t('recipes.noDishesLine')}
            testID="recipes-empty"
          />
        ) : (
          <ListCard>
            {entries.map((recipe, i) => {
              const status = recipeStatus(recipe.status);
              const label = recipeSlotLabel(recipe);
              return (
                <ListRow
                  key={recipe.target}
                  label={label}
                  line={recipe.lines.length > 0 ? recipeLinesText(recipe.lines) : undefined}
                  trailing={<Chip label={status.label} tone={status.tone} />}
                  trailingBelow
                  onPress={() => navigation.navigate('CafeRecipe', { target: recipe.target })}
                  accessibilityLabel={t('recipes.openLabel', { name: label, state: status.label })}
                  last={i === entries.length - 1}
                  testID={`recipe-${recipe.target}`}
                />
              );
            })}
          </ListCard>
        )}
      </View>
    </RefreshScroll>
  );
}

function Suggestions() {
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.recipeSuggestions(), [client]);
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const list = state.data ?? [];

  async function answer(s: CafeRecipeSuggestion, line: CafeRecipeSuggestionLine, accept: boolean) {
    if (busy) return;
    const action = { countId: s.closingCountId, target: line.target, productId: s.productId };
    setBusy(`${s.productId}|${line.target}`);
    setBanner(null);
    try {
      if (accept) {
        const recipe = await client.acceptRecipeSuggestion(action);
        setBanner({ tone: 'success', title: acceptedText(recipe, s.productId) });
      } else {
        await client.ignoreRecipeSuggestion(action);
        setBanner({
          tone: 'success',
          title: t('recipes.ignored', { label: recipeSlotLabel(line) }),
        });
      }
    } catch (error) {
      void actionRefused();
      setBanner({ tone: 'danger', title: errorText(error).title });
    } finally {
      setBusy(null);
      // Accepted, ignored or refused ("Reload the suggestions"): the list is out of date.
      reload();
    }
  }

  return (
    <RefreshScroll refreshing={refreshing} onRefresh={reload}>
      <View style={{ gap: tokens.space.md }}>
        {banner ? <Notice tone={banner.tone} title={banner.title} testID="suggest-banner" /> : null}
        {state.status === 'failed' && !state.data ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="suggest-load-error"
          />
        ) : !state.data ? (
          <>
            <AppText color="textSecondary">{t('recipes.suggestLoading')}</AppText>
            <SkeletonList rows={3} testID="suggest-loading" />
          </>
        ) : list.length === 0 ? (
          <EmptyState
            icon="count"
            title={t('recipes.noSuggestions')}
            sentence={t('recipes.noSuggestionsLine')}
            testID="suggest-empty"
          />
        ) : (
          list.map((s) => (
            <Card key={`${s.productId}|${s.closingCountId}`} testID={`suggest-${s.productId}`}>
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading">{suggestionTitle(s)}</AppText>
                <AppText variant="secondary" color="textSecondary">
                  {suggestionLine(s)}
                </AppText>
                {s.note ? <AppText>{s.note}</AppText> : null}
                {s.lines.map((line) => {
                  const key = `${s.productId}|${line.target}`;
                  const label = recipeSlotLabel(line);
                  return (
                    <View
                      key={line.target}
                      style={{
                        gap: tokens.space.sm,
                        paddingTop: tokens.space.sm,
                        borderTopWidth: 1,
                        borderTopColor: tokens.color.borderDefault,
                      }}
                    >
                      <AppText>{label}</AppText>
                      <AppText variant="secondary" color="textSecondary">
                        {suggestionChange(line, s.baseUnit)}
                      </AppText>
                      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                        <SecondaryButton
                          label={t('recipes.accept')}
                          accessibilityLabel={t('recipes.acceptLabel', { name: label })}
                          onPress={() => void answer(s, line, true)}
                          loading={busy === key}
                          disabled={busy != null}
                          style={{ flex: 1 }}
                          testID={`suggest-${s.productId}-${line.target}-accept`}
                        />
                        <SecondaryButton
                          label={t('recipes.ignore')}
                          accessibilityLabel={t('recipes.ignoreLabel', { name: label })}
                          onPress={() => void answer(s, line, false)}
                          disabled={busy != null}
                          style={{ flex: 1 }}
                          testID={`suggest-${s.productId}-${line.target}-ignore`}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            </Card>
          ))
        )}
      </View>
    </RefreshScroll>
  );
}
