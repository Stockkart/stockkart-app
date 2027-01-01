/**
 * One dish: add it, change it, move it to another section, delete it (web `MenuAdminPage.tsx`'s
 * dish panel, `DishPanelParts.tsx`, `DishDetailsFields.tsx`, `LinkedStockRow.tsx`).
 *
 * A NEW dish is three short steps, one question each: what it is (name, section, food mark), what
 * it costs (one price, or a price per portion), and where its ticket goes with the extras a guest
 * can pick (plus "More details": spicy, description, photo, on sale). An EXISTING dish shows the
 * same three blocks on one page, because changing a dish is usually one field.
 *
 * Saving: the screen never sends its own copy of the menu. It builds an operation ("this dish as
 * it was → as it is now") and `useMenuSave` applies it to the latest menu; on a revision clash the
 * menu is read again and the operation is applied to that. When the dish was deleted or the same
 * field was changed by someone else, nothing is written, the form stays open with what the user
 * typed and says what happened; the fields the user did not touch take the other person's values
 * (`rebasedDraft`), so pressing Save again only overwrites what the user means to.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { MenuItem, ShopMenu } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  Collapsible,
  ConfirmSheet,
  FormField,
  IconButton,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SkeletonList,
  TextButton,
  useFormErrors,
  type Choice,
  type NoticeTone,
  type Option,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { rupeesShort } from '../../../lib/money';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import {
  dishOf,
  dishProblems,
  draftOf,
  MAX_DESCRIPTION,
  newMenuId,
  NEW_SECTION,
  rebasedDraft,
  stationsOf,
  withPriceMode,
  type DishDraft,
  type DishProblemKey,
} from './dishForm';
import { pickDishPhoto } from './expoDishPhoto';
import { groupOptionsText, groupRuleText } from './groupForm';
import { changedFields, dishIn, type MenuOp } from './menuOps';
import { outcomeText } from './menuWords';
import { DishThumb, FoodTypeChips, StationField, ToggleRow } from './parts';
import { useLeaveGuard } from './useLeaveGuard';
import { useMenuSave } from './useMenuSave';

const PRICE_MODES: readonly Choice<'one' | 'portions'>[] = [
  { value: 'one', label: t('menuEdit.onePrice') },
  { value: 'portions', label: t('menuEdit.byPortion') },
];
const STEPS = 3;
const PHOTO = 72;
const REMOVE_ICON = 20;

/** The step of the new-dish flow a problem belongs to. */
export function stepOfProblem(key: string): number {
  return key === 'name' || key === 'section' || key === 'newSection' ? 0 : 1;
}

interface Banner {
  tone: NoticeTone;
  title: string;
  line?: string;
}

export function DishFormScreen() {
  const navigation = useNavigation<RootNavigation>();
  const params = useRoute<RouteProp<RootParams, 'CafeDish'>>().params ?? {};
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.menu(), [client]);
  const lots = useLoad(async () => (await client.sellCatalog()).directStock, [client]);
  // Back from the extras screens: the groups may have changed.
  useFocusReload(reload);
  const [latest, setLatest] = useState<ShopMenu | null>(null);
  const menu =
    latest && state.data && (latest.revision ?? 0) >= (state.data.revision ?? 0)
      ? latest
      : state.data;
  /** The dish as the form opened it (or as someone else left it, after a rebase); null = new. */
  const [base, setBase] = useState<{ dish: MenuItem; sectionId: string } | null>(null);
  const [draft, setDraft] = useState<DishDraft | null>(null);
  const [missing, setMissing] = useState(false);
  const [step, setStep] = useState(0);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [pickSection, setPickSection] = useState(false);
  const [more, setMore] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const form = useFormErrors<string>();
  const { saving, run } = useMenuSave();
  const ids = useRef({ dish: params.dishId ?? newMenuId(), section: newMenuId() });
  const knownGroups = useRef<Set<string> | null>(null);
  const expectGroup = useRef(false);

  // The form's first values, once the menu is here.
  useEffect(() => {
    if (!state.data || draft || missing) return;
    if (params.dishId) {
      const found = dishIn(state.data, params.dishId);
      if (!found) {
        setMissing(true);
        return;
      }
      setBase(found);
      setDraft(draftOf(found.dish, found.sectionId));
      return;
    }
    const sections = state.data.sections;
    const start = draftOf(
      null,
      params.newSection
        ? NEW_SECTION
        : params.sectionId && sections.some((s) => s.id === params.sectionId)
        ? params.sectionId
        : sections.length === 1
        ? sections[0].id
        : sections.length === 0
        ? NEW_SECTION
        : null,
    );
    setDraft({ ...start, newSection: params.newSection ?? '' });
  }, [state.data, draft, missing, params.dishId, params.sectionId, params.newSection]);

  // A group made from this form (New extras group → saved → back) is ticked on the dish.
  useEffect(() => {
    if (!menu) return;
    const now = new Set((menu.extraGroups ?? []).map((g) => g.id));
    const before = knownGroups.current;
    if (before && expectGroup.current) {
      const made = [...now].filter((id) => !before.has(id));
      if (made.length > 0) {
        expectGroup.current = false;
        setDraft((d) =>
          d
            ? {
                ...d,
                extraGroupIds: [
                  ...d.extraGroupIds,
                  ...made.filter((id) => !d.extraGroupIds.includes(id)),
                ],
              }
            : d,
        );
      }
    }
    knownGroups.current = now;
  }, [menu]);

  const adding = base == null;
  const stockItem = base?.dish.sellMode === 'direct';
  const stepped = !params.dishId && !stockItem;
  const dirty =
    draft != null &&
    (base
      ? changedFields(base.dish, dishOf(draft, base.dish, base.dish.id)).length > 0 ||
        draft.sectionId !== base.sectionId
      : draft.name.trim() !== '' ||
        draft.price.trim() !== '' ||
        draft.portions.some((p) => p.name.trim() !== ''));
  const guard = useLeaveGuard(dirty);

  function change(patch: Partial<DishDraft>) {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  }

  function problemsOf(d: DishDraft): Partial<Record<DishProblemKey, string>> {
    return dishProblems(d, stockItem);
  }

  function next() {
    if (!draft) return;
    const all = problemsOf(draft);
    const here = Object.fromEntries(
      Object.entries(all).filter(([key]) => stepOfProblem(key) === step),
    );
    if (!form.show(here)) return;
    setStep(step + 1);
  }

  async function save() {
    if (!draft || !menu || saving) return;
    const problems = problemsOf(draft);
    if (!form.show(problems)) {
      if (stepped) setStep(Math.min(...Object.keys(problems).map(stepOfProblem)));
      return;
    }
    if (uploading) return;
    setBanner(null);
    const newSection =
      draft.sectionId === NEW_SECTION
        ? { id: ids.current.section, title: draft.newSection.trim() }
        : undefined;
    const toSectionId = newSection ? newSection.id : draft.sectionId ?? '';
    const op: MenuOp = base
      ? {
          kind: 'editDish',
          dishId: base.dish.id,
          base: base.dish,
          next: dishOf(draft, base.dish, base.dish.id),
          fromSectionId: base.sectionId,
          toSectionId,
          newSection,
        }
      : {
          kind: 'addDish',
          sectionId: toSectionId,
          newSection,
          dish: dishOf(draft, null, ids.current.dish),
        };
    const outcome = await run(menu, op);
    if (!outcome) return;
    if (outcome.kind === 'saved') {
      guard.allow();
      navigation.goBack();
      return;
    }
    void actionRefused();
    setLatest(outcome.menu);
    const text = outcomeText(outcome);
    if (text) setBanner({ tone: 'danger', ...text });
    if (outcome.kind !== 'stopped') return;
    const problem = outcome.problem;
    if (problem.kind === 'dishChanged' && base) {
      // Their values for what the user did not touch; the user's own stay. Save again = keep mine.
      const where = dishIn(outcome.menu, base.dish.id);
      setDraft(rebasedDraft(draft, base.dish, problem.fresh as MenuItem));
      setBase({ dish: problem.fresh as MenuItem, sectionId: where?.sectionId ?? base.sectionId });
    } else if (problem.kind === 'dishGone') {
      // Save again adds it back as a new dish with what is on the form.
      setBase(null);
      if (!outcome.menu.sections.some((s) => s.id === draft.sectionId)) change({ sectionId: null });
    } else if (problem.kind === 'sectionGone') {
      change({ sectionId: null });
      form.set('section', t('menuEdit.needSection'));
      if (stepped) setStep(0);
    }
  }

  async function remove() {
    setDeleting(false);
    if (!base || !menu) return;
    const outcome = await run(menu, { kind: 'deleteDish', dishId: base.dish.id });
    if (!outcome) return;
    if (outcome.kind === 'saved') {
      guard.allow();
      navigation.goBack();
      return;
    }
    void actionRefused();
    setLatest(outcome.menu);
    const text = outcomeText(outcome);
    if (text) setBanner({ tone: 'danger', ...text });
  }

  async function move(by: -1 | 1) {
    setMore(false);
    if (!base || !menu) return;
    const outcome = await run(menu, { kind: 'moveDish', dishId: base.dish.id, by });
    if (!outcome) return;
    setLatest(outcome.menu);
    const text = outcomeText(outcome);
    if (text) {
      void actionRefused();
      setBanner({ tone: 'danger', ...text });
    } else setBanner({ tone: 'success', title: t('menuEdit.moved', { name: base.dish.name }) });
  }

  async function photo(source: 'camera' | 'gallery') {
    if (uploading) return;
    setBanner(null);
    try {
      const picked = await pickDishPhoto(source);
      if (picked.kind === 'denied') {
        setBanner({ tone: 'warning', title: t('menuEdit.cameraDenied') });
        return;
      }
      if (picked.kind !== 'picked') return;
      setUploading(true);
      const { photoKey } = await client.uploadMenuPhoto(picked.photo);
      change({ photoKey });
    } catch (error) {
      void actionRefused();
      setBanner({ tone: 'danger', title: errorText(error).title });
    } finally {
      setUploading(false);
    }
  }

  const title = adding && !params.dishId ? t('menuEdit.newDish') : t('menuEdit.dish');
  const back = () => {
    if (stepped && step > 0) setStep(step - 1);
    else guard.back();
  };

  if (missing || !draft || !menu) {
    return (
      <Screen title={title} onBack={() => navigation.goBack()} backTestID="dish-back" testID="dish">
        {missing ? (
          <Notice
            tone="warning"
            title={t('menuEdit.dishNotOnMenu')}
            action={{ label: t('common.back'), onPress: () => navigation.goBack() }}
            testID="dish-missing"
          />
        ) : state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="dish-load-error"
          />
        ) : (
          <SkeletonList rows={5} testID="dish-loading" />
        )}
      </Screen>
    );
  }

  const sections = menu.sections;
  const sectionOptions: Option[] = [
    ...sections.map((s) => ({ value: s.id, label: s.title })),
    { value: NEW_SECTION, label: t('menuEdit.newSectionChoice') },
  ];
  const sectionTitle =
    draft.sectionId === NEW_SECTION
      ? t('menuEdit.newSectionChoice')
      : sections.find((s) => s.id === draft.sectionId)?.title ?? '';
  const groups = menu.extraGroups ?? [];
  const lot = stockItem
    ? (lots.state.data ?? []).find((l) => l.id === base?.dish.inventoryId)
    : null;
  const at = base ? dishIn(menu, base.dish.id) : null;
  const siblings = at ? sections.find((s) => s.id === at.sectionId)?.items ?? [] : [];
  const place = base ? siblings.findIndex((d) => d.id === base.dish.id) : -1;
  const lastOfSection = siblings.length === 1;

  const whatBlock = (
    <View style={{ gap: tokens.space.md }}>
      {stockItem ? (
        <Notice
          tone="info"
          title={base?.dish.name ?? ''}
          line={
            lot
              ? t('menuEdit.stockItemLine', {
                  price: rupeesShort(lot.priceToRetail ?? 0),
                  count: lot.currentCount ?? 0,
                })
              : lots.state.status === 'ready'
              ? t('menuEdit.stockItemMissing')
              : t('menuEdit.stockItemOwns')
          }
          testID="dish-stock"
        />
      ) : (
        <FormField
          label={t('menuEdit.dishName')}
          value={draft.name}
          onChangeText={form.changing('name', (name: string) => change({ name }))}
          placeholder={t('menuEdit.dishNameHint')}
          autoCapitalize="words"
          {...form.field('name')}
          testID="dish-name"
        />
      )}
      <PickerField
        label={t('menuEdit.section')}
        value={sectionTitle}
        placeholder={t('menuEdit.chooseSection')}
        onPress={() => setPickSection(true)}
        error={form.errors.section}
        anchorRef={form.anchor('section')}
        testID="dish-section"
      />
      {draft.sectionId === NEW_SECTION ? (
        <FormField
          label={t('menuEdit.sectionName')}
          value={draft.newSection}
          onChangeText={form.changing('newSection', (newSection: string) => change({ newSection }))}
          placeholder={t('menuEdit.sectionNameHint')}
          autoCapitalize="words"
          {...form.field('newSection')}
          testID="dish-new-section"
        />
      ) : null}
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="secondary" color="textSecondary">
          {t('menuEdit.foodType')}
        </AppText>
        <FoodTypeChips
          value={draft.foodType}
          onChange={(foodType) => change({ foodType })}
          testID="dish-food"
        />
      </View>
    </View>
  );

  const priceBlock = (
    <View style={{ gap: tokens.space.md }}>
      <ChoiceChips
        choices={PRICE_MODES}
        value={draft.priceMode}
        onChange={(mode) => {
          form.clearAll();
          setDraft(withPriceMode(draft, mode));
        }}
        label={t('menuEdit.howPriced')}
        layout="fill"
        testID="dish-price-mode"
      />
      {draft.priceMode === 'one' ? (
        <FormField
          label={t('menuEdit.price')}
          value={draft.price}
          onChangeText={form.changing('price', (price: string) => change({ price }))}
          numeric="decimal"
          prefix="₹"
          selectTextOnFocus
          {...form.field('price')}
          testID="dish-price"
        />
      ) : (
        <View style={{ gap: tokens.space.sm }} ref={form.anchor('portions')}>
          <AppText variant="secondary" color="textSecondary">
            {t('menuEdit.portionsHelp')}
          </AppText>
          {draft.portions.map((p, i) => (
            <View key={i} style={{ gap: tokens.space.xs }} ref={form.anchor(`portion-${i}`)}>
              <View
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm }}
              >
                <View style={{ flex: 1.25, minWidth: 0 }}>
                  <FormField
                    label={t('menuEdit.portion')}
                    labelPosition="inside"
                    value={p.name}
                    onChangeText={(name) => {
                      form.clear(`portion-${i}`);
                      form.clear('portions');
                      change({
                        portions: draft.portions.map((x, j) => (j === i ? { ...x, name } : x)),
                      });
                    }}
                    placeholder={
                      i === 0
                        ? t('menuEdit.portionHalf')
                        : i === 1
                        ? t('menuEdit.portionFull')
                        : t('menuEdit.portion')
                    }
                    autoCapitalize="words"
                    testID={`dish-portion-${i}-name`}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <FormField
                    label={t('menuEdit.price')}
                    labelPosition="inside"
                    value={p.price}
                    onChangeText={(price) => {
                      form.clear(`portion-${i}`);
                      change({
                        portions: draft.portions.map((x, j) => (j === i ? { ...x, price } : x)),
                      });
                    }}
                    numeric="decimal"
                    prefix="₹"
                    selectTextOnFocus
                    testID={`dish-portion-${i}-price`}
                  />
                </View>
                <View style={{ paddingTop: tokens.space.xs }}>
                  <IconButton
                    icon="close"
                    label={t('menuEdit.removePortion', { name: p.name.trim() || String(i + 1) })}
                    onPress={() => {
                      form.clearAll();
                      change({ portions: draft.portions.filter((_, j) => j !== i) });
                    }}
                    size={REMOVE_ICON}
                    color="textSecondary"
                    testID={`dish-portion-${i}-remove`}
                  />
                </View>
              </View>
              {form.errors[`portion-${i}`] ? (
                <AppText variant="secondary" color="danger" testID={`dish-portion-${i}-error`}>
                  {form.errors[`portion-${i}`]}
                </AppText>
              ) : null}
            </View>
          ))}
          {form.errors.portions ? (
            <AppText variant="secondary" color="danger" testID="dish-portions-error">
              {form.errors.portions}
            </AppText>
          ) : null}
          <TextButton
            label={t('menuEdit.addPortion')}
            icon="plus"
            onPress={() =>
              change({ portions: [...draft.portions, { id: '', name: '', price: '' }] })
            }
            testID="dish-portion-add"
          />
        </View>
      )}
    </View>
  );

  const kitchenBlock = (
    <View style={{ gap: tokens.space.md }}>
      <StationField
        label={t('menuEdit.station')}
        helper={t('menuEdit.stationHelp')}
        value={draft.station}
        stations={stationsOf(menu)}
        onChange={(station) => change({ station })}
        testID="dish-station"
      />
      {stockItem ? null : (
        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('menuEdit.extras')}
          </AppText>
          <AppText variant="secondary" color="textSecondary">
            {groups.length === 0 ? t('menuEdit.noExtrasYet') : t('menuEdit.extrasPick')}
          </AppText>
          {groups.length > 0 ? (
            <ListCard>
              {groups.map((g, i) => (
                <ToggleRow
                  key={g.id}
                  label={g.name}
                  line={`${groupRuleText(g)}: ${groupOptionsText(g)}`}
                  value={draft.extraGroupIds.includes(g.id)}
                  onChange={(on) =>
                    change({
                      extraGroupIds: on
                        ? [...draft.extraGroupIds, g.id]
                        : draft.extraGroupIds.filter((id) => id !== g.id),
                    })
                  }
                  onLabel={t('menuEdit.offered')}
                  offLabel={t('menuEdit.notOffered')}
                  last={i === groups.length - 1}
                  testID={`dish-extra-${g.id}`}
                />
              ))}
            </ListCard>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
            <TextButton
              label={t('menuEdit.newGroup')}
              icon="plus"
              onPress={() => {
                expectGroup.current = true;
                navigation.navigate('CafeExtraGroup', {});
              }}
              testID="dish-extra-new"
            />
            {groups.length > 0 ? (
              <TextButton
                label={t('menuEdit.changeGroups')}
                onPress={() => navigation.navigate('CafeExtras')}
                testID="dish-extra-edit"
              />
            ) : null}
          </View>
        </View>
      )}
    </View>
  );

  const detailsBlock = stockItem ? (
    <ListCard>
      <ToggleRow
        label={t('menuEdit.onSaleNow')}
        value={draft.available}
        onChange={(available) => change({ available })}
        onLabel={t('cafe.onSale')}
        offLabel={t('cafe.soldOut')}
        offTone="danger"
        last
        testID="dish-on-sale"
      />
    </ListCard>
  ) : (
    <Collapsible
      title={t('menuEdit.moreDetails')}
      summary={t('menuEdit.moreDetailsSummary')}
      defaultOpen={
        draft.spicy || draft.description !== '' || draft.photoKey !== '' || !draft.available
      }
      testID="dish-details"
    >
      <View style={{ gap: tokens.space.md }}>
        <ListCard>
          <ToggleRow
            label={t('menuEdit.spicy')}
            value={draft.spicy}
            onChange={(spicy) => change({ spicy })}
            testID="dish-spicy"
          />
          <ToggleRow
            label={t('menuEdit.onSaleNow')}
            value={draft.available}
            onChange={(available) => change({ available })}
            onLabel={t('cafe.onSale')}
            offLabel={t('cafe.soldOut')}
            offTone="danger"
            last
            testID="dish-on-sale"
          />
        </ListCard>
        <FormField
          label={t('menuEdit.description')}
          value={draft.description}
          onChangeText={(description) => change({ description })}
          placeholder={t('menuEdit.descriptionHint')}
          helper={t('menuEdit.descriptionCount', {
            count: draft.description.length,
            max: MAX_DESCRIPTION,
          })}
          maxLength={MAX_DESCRIPTION}
          multiline
          testID="dish-description"
        />
        <View style={{ flexDirection: 'row', gap: tokens.space.md, alignItems: 'flex-start' }}>
          <DishThumb
            name={draft.name || t('menuEdit.newDish')}
            photoKey={draft.photoKey}
            size={PHOTO}
            testID="dish"
          />
          <View style={{ flex: 1, minWidth: 0, gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {uploading
                ? t('menuEdit.photoUploading')
                : draft.photoKey
                ? t('menuEdit.photoSet')
                : t('menuEdit.photoNone')}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
              <TextButton
                label={t('menuEdit.takePhoto')}
                icon="camera"
                onPress={() => void photo('camera')}
                disabled={uploading}
                testID="dish-photo-camera"
              />
              <TextButton
                label={t('menuEdit.choosePhoto')}
                icon="photos"
                onPress={() => void photo('gallery')}
                disabled={uploading}
                testID="dish-photo-gallery"
              />
              {draft.photoKey ? (
                <TextButton
                  label={t('menuEdit.removePhoto')}
                  onPress={() => change({ photoKey: '' })}
                  disabled={uploading}
                  testID="dish-photo-remove"
                />
              ) : null}
            </View>
          </View>
        </View>
      </View>
    </Collapsible>
  );

  const heading = (id: 'menuEdit.stepWhat' | 'menuEdit.stepPrice' | 'menuEdit.stepKitchen') => (
    <AppText variant="heading" accessibilityRole="header">
      {t(id)}
    </AppText>
  );
  const last = !stepped || step === STEPS - 1;

  return (
    <Screen
      title={title}
      onBack={back}
      backTestID="dish-back"
      action={base && !adding ? moreAction(() => setMore(true), 'dish-more') : undefined}
      scroll
      scrollRef={form.scrollRef}
      testID="dish"
      footer={
        last ? (
          <PrimaryButton
            label={uploading ? t('menuEdit.photoUploading') : t('menuEdit.saveDish')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving || uploading}
            testID="dish-save"
          />
        ) : (
          <PrimaryButton label={t('menuEdit.next')} onPress={next} testID="dish-next" />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {banner ? (
          <Notice tone={banner.tone} title={banner.title} line={banner.line} testID="dish-banner" />
        ) : null}
        {stepped ? (
          <>
            <AppText variant="secondary" color="textSecondary" testID="dish-step">
              {t('menuEdit.stepOf', { step: step + 1, steps: STEPS })}
            </AppText>
            {step === 0 ? (
              <>
                {heading('menuEdit.stepWhat')}
                {whatBlock}
              </>
            ) : step === 1 ? (
              <>
                {heading('menuEdit.stepPrice')}
                {priceBlock}
              </>
            ) : (
              <>
                {heading('menuEdit.stepKitchen')}
                {kitchenBlock}
                {detailsBlock}
              </>
            )}
          </>
        ) : (
          <>
            <Card>{whatBlock}</Card>
            {stockItem ? null : (
              <Card>
                <View style={{ gap: tokens.space.md }}>
                  {heading('menuEdit.stepPrice')}
                  {priceBlock}
                </View>
              </Card>
            )}
            <Card>{kitchenBlock}</Card>
            {detailsBlock}
          </>
        )}
      </View>

      <OptionSheet
        visible={pickSection}
        title={t('menuEdit.section')}
        options={sectionOptions}
        value={draft.sectionId}
        onPick={(sectionId) => {
          setPickSection(false);
          form.clear('section');
          change({ sectionId });
        }}
        onCancel={() => setPickSection(false)}
        testID="dish-section-sheet"
      />
      <BottomSheet
        visible={more}
        title={base?.dish.name ?? ''}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        testID="dish-more-sheet"
      >
        <ListCard>
          {place > 0 ? (
            <ListRow
              icon="chevronUp"
              label={t('menuEdit.moveUp')}
              onPress={() => void move(-1)}
              testID="dish-move-up"
            />
          ) : null}
          {place >= 0 && place < siblings.length - 1 ? (
            <ListRow
              icon="chevronDown"
              label={t('menuEdit.moveDown')}
              onPress={() => void move(1)}
              testID="dish-move-down"
            />
          ) : null}
          <ListRow
            icon="trash"
            label={stockItem ? t('menuEdit.removeFromMenu') : t('menuEdit.deleteDish')}
            onPress={() => {
              setMore(false);
              setDeleting(true);
            }}
            last
            testID="dish-delete"
          />
        </ListCard>
      </BottomSheet>
      <ConfirmSheet
        visible={deleting}
        question={t('menuEdit.deleteDishAsk', { name: base?.dish.name ?? '' })}
        explanation={
          lastOfSection
            ? t('menuEdit.deleteLastDish', {
                section: sections.find((s) => s.id === at?.sectionId)?.title ?? '',
              })
            : undefined
        }
        confirmLabel={t('menuEdit.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
        testID="dish-delete-ask"
      />
      <ConfirmSheet
        visible={guard.asking}
        question={t('menuEdit.leaveAsk')}
        explanation={t('menuEdit.leaveLine')}
        confirmLabel={t('menuEdit.leave')}
        cancelLabel={t('menuEdit.keepEditing')}
        onConfirm={guard.leave}
        onCancel={guard.stay}
        testID="dish-leave"
      />
    </Screen>
  );
}
