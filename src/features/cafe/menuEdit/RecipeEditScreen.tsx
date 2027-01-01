/**
 * One recipe (web `RecipeEditor.tsx`): what one plate of a dish, a portion or an extra option
 * uses. Either "No ingredients to track" (nothing comes off stock, and it stops showing as
 * missing), or ingredient lines: find the ingredient by name (the registration search,
 * `/products/suggest`, as Throw away does), type a whole amount in the ingredient's own unit.
 *
 * Unit rule (`RecipeUnits`): a recipe can only use an ingredient counted in grams, millilitres or
 * pieces. Others are listed but cannot be picked, with the reason; if one is saved anyway the
 * server's refusal is shown word for word, like every other refusal here.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { CafeRecipe } from '../../../api/cafeMenuContracts';
import type { ProductSuggestion } from '../../../api/contracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ConfirmSheet,
  FormField,
  IconButton,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  useFormErrors,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { SEARCH_DEBOUNCE_MS } from '../../sell/directAdd';
import { unitLabel, unitName } from '../cafeForms';
import { ToggleRow } from './parts';
import {
  lineDraftsOf,
  recipeProblems,
  recipeRequest,
  recipeSlotLabel,
  recipeUnitAllowed,
  type RecipeLineDraft,
} from './recipeView';
import { useLeaveGuard } from './useLeaveGuard';

const REMOVE_ICON = 20;

export function RecipeEditScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { target } = useRoute<RouteProp<RootParams, 'CafeRecipe'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.recipes(false), [client]);
  const [recipe, setRecipe] = useState<CafeRecipe | null>(null);
  const [missing, setMissing] = useState(false);
  const [noIngredients, setNoIngredients] = useState(false);
  const [lines, setLines] = useState<RecipeLineDraft[]>([]);
  const [changed, setChanged] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ProductSuggestion[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const form = useFormErrors<string>();
  const busy = useRef(false);
  const run = useRef(0);
  const guard = useLeaveGuard(changed);

  useEffect(() => {
    if (!state.data || recipe || missing) return;
    const entry = state.data.entries.find((e) => e.target === target);
    if (!entry) {
      setMissing(true);
      return;
    }
    setRecipe(entry);
    setNoIngredients(entry.noIngredients);
    setLines(lineDraftsOf(entry));
  }, [state.data, recipe, missing, target]);

  useEffect(() => {
    const text = query.trim();
    const id = ++run.current;
    if (text.length < 2) {
      setFound(null);
      return;
    }
    const timer = setTimeout(() => {
      client.suggestProducts(text).then(
        (list) => id === run.current && setFound(list),
        () => id === run.current && setFound([]),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  async function save() {
    if (!recipe || busy.current) return;
    if (!form.show(recipeProblems(noIngredients, lines))) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await client.saveRecipe(recipeRequest(recipe.target, noIngredients, lines));
      guard.allow();
      navigation.goBack();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(false);
    if (!recipe || busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await client.deleteRecipe(recipe.target);
      guard.allow();
      navigation.goBack();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  if (missing || !recipe) {
    return (
      <Screen
        title={t('recipes.recipe')}
        onBack={() => navigation.goBack()}
        backTestID="recipe-back"
        testID="recipe"
      >
        {missing ? (
          <Notice
            tone="warning"
            title={t('recipes.notOnMenu')}
            action={{ label: t('common.back'), onPress: () => navigation.goBack() }}
            testID="recipe-missing"
          />
        ) : state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="recipe-load-error"
          />
        ) : (
          <SkeletonList rows={4} testID="recipe-loading" />
        )}
      </Screen>
    );
  }

  const label = recipeSlotLabel(recipe);
  const offered = (found ?? []).filter((p) => !lines.some((l) => l.productId === p.id));
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('recipes.recipe')}
      onBack={guard.back}
      backTestID="recipe-back"
      action={
        recipe.status !== 'MISSING' ? moreAction(() => setMore(true), 'recipe-more') : undefined
      }
      scroll
      scrollRef={form.scrollRef}
      testID="recipe"
      footer={
        <PrimaryButton
          label={t('recipes.save')}
          onPress={() => void save()}
          loading={saving}
          disabled={saving}
          testID="recipe-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="heading" accessibilityRole="header" testID="recipe-label">
          {label}
        </AppText>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="recipe-error"
          />
        ) : null}
        <ListCard>
          <ToggleRow
            label={t('recipes.noIngredients')}
            line={noIngredients ? t('recipes.noIngredientsOn') : t('recipes.noIngredientsOff')}
            value={noIngredients}
            onChange={(on) => {
              form.clearAll();
              setChanged(true);
              setNoIngredients(on);
            }}
            onLabel={t('menuEdit.yes')}
            offLabel={t('menuEdit.no')}
            last
            testID="recipe-none"
          />
        </ListCard>
        {noIngredients ? null : (
          <>
            <AppText color="textSecondary">{t('recipes.perPlate')}</AppText>
            {lines.map((line, i) => (
              <View
                key={line.productId}
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <FormField
                    label={line.name}
                    value={line.quantity}
                    onChangeText={form.changing(`line-${i}`, (quantity: string) => {
                      setChanged(true);
                      setLines((all) => all.map((l, j) => (j === i ? { ...l, quantity } : l)));
                    })}
                    numeric="whole"
                    suffix={unitLabel(line.baseUnit)}
                    helper={t('cafe.countedIn', { unit: unitName(line.baseUnit) })}
                    selectTextOnFocus
                    {...form.field(`line-${i}`)}
                    testID={`recipe-line-${line.productId}`}
                  />
                </View>
                <View style={{ paddingTop: tokens.space.lg }}>
                  <IconButton
                    icon="close"
                    label={t('recipes.removeLine', { name: line.name })}
                    onPress={() => {
                      form.clearAll();
                      setChanged(true);
                      setLines((all) => all.filter((_, j) => j !== i));
                    }}
                    size={REMOVE_ICON}
                    color="textSecondary"
                    testID={`recipe-line-${line.productId}-remove`}
                  />
                </View>
              </View>
            ))}
            <View ref={form.anchor('lines')} style={{ gap: tokens.space.sm }}>
              <SearchField
                value={query}
                onChangeText={form.changing('lines', setQuery)}
                placeholder={t('recipes.addIngredient')}
                label={t('recipes.addIngredient')}
                clearLabel={t('common.clear')}
                testID="recipe-search"
              />
              {form.errors.lines ? (
                <AppText variant="secondary" color="danger" testID="recipe-lines-error">
                  {form.errors.lines}
                </AppText>
              ) : null}
              {query.trim().length >= 2 && found == null ? (
                <SkeletonList rows={2} testID="recipe-searching" />
              ) : found && offered.length === 0 ? (
                <Notice
                  tone="info"
                  title={found.length === 0 ? t('cafe.noIngredient') : t('recipes.alreadyAdded')}
                  testID="recipe-search-none"
                />
              ) : found ? (
                <ListCard>
                  {offered.map((p, i) => {
                    const ok = recipeUnitAllowed(p.baseUnit);
                    return (
                      <ListRow
                        key={p.id}
                        icon={ok ? 'plus' : 'info'}
                        label={p.name}
                        line={
                          ok
                            ? t('cafe.countedIn', { unit: unitName(p.baseUnit) })
                            : t('recipes.unitNotAllowed', { unit: unitName(p.baseUnit) })
                        }
                        disabled={!ok}
                        onPress={
                          ok
                            ? () => {
                                form.clear('lines');
                                setChanged(true);
                                setLines((all) => [
                                  ...all,
                                  {
                                    productId: p.id,
                                    name: p.name,
                                    baseUnit: p.baseUnit ?? null,
                                    quantity: '',
                                  },
                                ]);
                                setQuery('');
                              }
                            : undefined
                        }
                        last={i === offered.length - 1}
                        testID={`recipe-add-${p.id}`}
                      />
                    );
                  })}
                </ListCard>
              ) : null}
            </View>
          </>
        )}
      </View>

      <BottomSheet
        visible={more}
        title={label}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        testID="recipe-more-sheet"
      >
        <ListCard>
          <ListRow
            icon="trash"
            label={t('recipes.delete')}
            onPress={() => {
              setMore(false);
              setDeleting(true);
            }}
            last
            testID="recipe-delete"
          />
        </ListCard>
      </BottomSheet>
      <ConfirmSheet
        visible={deleting}
        question={t('recipes.deleteAsk', { name: label })}
        explanation={t('recipes.deleteLine')}
        confirmLabel={t('menuEdit.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
        testID="recipe-delete-ask"
      />
      <ConfirmSheet
        visible={guard.asking}
        question={t('menuEdit.leaveAsk')}
        explanation={t('menuEdit.leaveLine')}
        confirmLabel={t('menuEdit.leave')}
        cancelLabel={t('menuEdit.keepEditing')}
        onConfirm={guard.leave}
        onCancel={guard.stay}
        testID="recipe-leave"
      />
    </Screen>
  );
}
