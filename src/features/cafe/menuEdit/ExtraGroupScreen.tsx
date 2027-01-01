/**
 * One extras group: its name, whether the guest must choose, how many can be picked, and its
 * options with their price, food mark and whether each is available (web `ExtraGroupsEditor.tsx`).
 * A group is the shop's: every dish that offers it shows the same options, and the form says so
 * when other dishes use it. Saved at once as one operation (`saveGroup`), so a dish form that
 * opened this screen finds the new group when it comes back.
 *
 * Ids are never typed. A saved group and its saved options keep theirs whatever they are renamed
 * to; new ones are sent without an id and the server makes a slug of the name.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { ExtraGroup, ShopMenu } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ConfirmSheet,
  FormField,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  TextButton,
  useFormErrors,
  type NoticeTone,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { dotJoin } from '../../../lib/text';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { FOOD_LABEL } from './dishForm';
import {
  groupDraftOf,
  groupOf,
  groupProblems,
  withMax,
  withMin,
  withOption,
  withRequired,
  type GroupDraft,
  type OptionDraft,
} from './groupForm';
import { dishesUsing } from './menuOps';
import { outcomeText } from './menuWords';
import { CountRow, FoodTypeChips, ToggleRow } from './parts';
import { useLeaveGuard } from './useLeaveGuard';
import { useMenuSave } from './useMenuSave';

interface Banner {
  tone: NoticeTone;
  title: string;
  line?: string;
}

function sameDraft(a: GroupDraft, b: GroupDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function ExtraGroupScreen() {
  const navigation = useNavigation<RootNavigation>();
  const params = useRoute<RouteProp<RootParams, 'CafeExtraGroup'>>().params ?? {};
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.menu(), [client]);
  const [latest, setLatest] = useState<ShopMenu | null>(null);
  const menu = latest ?? state.data;
  const [base, setBase] = useState<ExtraGroup | null>(null);
  const [draft, setDraft] = useState<GroupDraft | null>(null);
  const [first, setFirst] = useState<GroupDraft | null>(null);
  const [missing, setMissing] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [optionAt, setOptionAt] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const form = useFormErrors<string>();
  const { saving, run } = useMenuSave();

  useEffect(() => {
    if (!state.data || draft || missing) return;
    const found = params.groupId
      ? (state.data.extraGroups ?? []).find((g) => g.id === params.groupId) ?? null
      : null;
    if (params.groupId && !found) {
      setMissing(true);
      return;
    }
    const start = groupDraftOf(found);
    setBase(found);
    setDraft(start);
    setFirst(start);
  }, [state.data, draft, missing, params.groupId]);

  const dirty = draft != null && first != null && !sameDraft(draft, first);
  const guard = useLeaveGuard(dirty);

  function change(next: GroupDraft) {
    setDraft(next);
  }
  function changeOption(i: number, patch: Partial<OptionDraft>) {
    if (!draft) return;
    form.clear(`option-${i}`);
    form.clear('options');
    form.clear('pick');
    change({ ...draft, options: draft.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  }

  async function save() {
    if (!draft || !menu || saving) return;
    if (!form.show(groupProblems(draft))) return;
    setBanner(null);
    const outcome = await run(menu, { kind: 'saveGroup', base, next: groupOf(draft, base) });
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
    // Save again keeps what is on the form: over their change, or as a new group when it is gone.
    if (outcome.problem.kind === 'groupChanged') setBase(outcome.problem.fresh);
    else if (outcome.problem.kind === 'groupGone') {
      setBase(null);
      setDraft({ ...draft, options: draft.options.map((o) => ({ ...o, id: undefined })) });
    }
  }

  async function remove() {
    setDeleting(false);
    if (!base || !menu) return;
    const outcome = await run(menu, { kind: 'deleteGroup', groupId: base.id });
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

  const title = params.groupId ? t('menuEdit.group') : t('menuEdit.newGroup');
  if (missing || !draft || !menu) {
    return (
      <Screen
        title={title}
        onBack={() => navigation.goBack()}
        backTestID="group-back"
        testID="group"
      >
        {missing ? (
          <Notice
            tone="warning"
            title={t('menuEdit.groupGone')}
            action={{ label: t('common.back'), onPress: () => navigation.goBack() }}
            testID="group-missing"
          />
        ) : state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="group-load-error"
          />
        ) : (
          <SkeletonList rows={5} testID="group-loading" />
        )}
      </Screen>
    );
  }

  const usedBy = base ? dishesUsing(menu, base.id) : [];
  const named = draft.options.filter((o) => o.name.trim() !== '').length;
  const option = optionAt != null ? draft.options[optionAt] : null;

  return (
    <Screen
      title={title}
      onBack={guard.back}
      backTestID="group-back"
      action={base ? moreAction(() => setMore(true), 'group-more') : undefined}
      scroll
      scrollRef={form.scrollRef}
      testID="group"
      footer={
        <PrimaryButton
          label={t('menuEdit.saveGroup')}
          onPress={() => void save()}
          loading={saving}
          disabled={saving}
          testID="group-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {banner ? (
          <Notice
            tone={banner.tone}
            title={banner.title}
            line={banner.line}
            testID="group-banner"
          />
        ) : null}
        {usedBy.length > 0 ? (
          <Notice
            tone="info"
            title={t('menuEdit.groupShared', { count: usedBy.length })}
            line={t('menuEdit.groupSharedLine', { names: usedBy.join(', ') })}
            testID="group-shared"
          />
        ) : (
          <AppText color="textSecondary">{t('menuEdit.groupIntro')}</AppText>
        )}
        <FormField
          label={t('menuEdit.groupName')}
          value={draft.name}
          onChangeText={form.changing('name', (name: string) => change({ ...draft, name }))}
          placeholder={t('menuEdit.groupNameHint')}
          autoCapitalize="sentences"
          {...form.field('name')}
          testID="group-name"
        />

        <View style={{ gap: tokens.space.sm }} ref={form.anchor('options')}>
          <AppText variant="heading" accessibilityRole="header">
            {t('menuEdit.options')}
          </AppText>
          {draft.options.map((o, i) => (
            <View key={i} style={{ gap: tokens.space.xs }} ref={form.anchor(`option-${i}`)}>
              <View
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm }}
              >
                <View style={{ flex: 1.4, minWidth: 0 }}>
                  <FormField
                    label={t('menuEdit.option')}
                    labelPosition="inside"
                    value={o.name}
                    onChangeText={(name) => changeOption(i, { name })}
                    placeholder={t('menuEdit.optionHint')}
                    autoCapitalize="sentences"
                    testID={`group-option-${i}-name`}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <FormField
                    label={t('menuEdit.extraPrice')}
                    labelPosition="inside"
                    value={o.price}
                    onChangeText={(price) => changeOption(i, { price })}
                    numeric="decimal"
                    prefix="₹"
                    placeholder="0"
                    selectTextOnFocus
                    testID={`group-option-${i}-price`}
                  />
                </View>
              </View>
              {form.errors[`option-${i}`] ? (
                <AppText variant="secondary" color="danger" testID={`group-option-${i}-error`}>
                  {form.errors[`option-${i}`]}
                </AppText>
              ) : null}
              <TextButton
                label={dotJoin(
                  o.foodType === 'NONE' ? t('menuEdit.foodNotSet') : t(FOOD_LABEL[o.foodType]),
                  o.available ? t('menuEdit.available') : t('cafe.soldOut'),
                  t('menuEdit.optionMore'),
                )}
                onPress={() => setOptionAt(i)}
                accessibilityLabel={t('menuEdit.optionMoreFor', {
                  name: o.name.trim() || String(i + 1),
                })}
                testID={`group-option-${i}-more`}
              />
            </View>
          ))}
          {form.errors.options ? (
            <AppText variant="secondary" color="danger" testID="group-options-error">
              {form.errors.options}
            </AppText>
          ) : null}
          <TextButton
            label={t('menuEdit.addOption')}
            icon="plus"
            onPress={() => change(withOption(draft))}
            testID="group-option-add"
          />
        </View>

        <View style={{ gap: tokens.space.sm }} ref={form.anchor('pick')}>
          <AppText variant="heading" accessibilityRole="header">
            {t('menuEdit.howMany')}
          </AppText>
          <Card flush>
            <ToggleRow
              label={t('menuEdit.mustChoose')}
              line={draft.required ? t('menuEdit.mustChooseOn') : t('menuEdit.mustChooseOff')}
              value={draft.required}
              onChange={(required) => {
                form.clear('pick');
                change(withRequired(draft, required));
              }}
              onLabel={t('menuEdit.yes')}
              offLabel={t('menuEdit.no')}
              testID="group-required"
            />
            {draft.required ? (
              <CountRow
                label={t('menuEdit.atLeast')}
                value={draft.min}
                onChange={(min) => change(withMin(draft, min))}
                testID="group-min"
              />
            ) : null}
            <CountRow
              label={t('menuEdit.atMost')}
              line={t('menuEdit.ofOptions', { count: Math.max(1, named) })}
              value={draft.max}
              onChange={(max) => {
                form.clear('pick');
                change(withMax(draft, max));
              }}
              testID="group-max"
            />
          </Card>
          {form.errors.pick ? (
            <AppText variant="secondary" color="danger" testID="group-pick-error">
              {form.errors.pick}
            </AppText>
          ) : null}
        </View>
      </View>

      <BottomSheet
        visible={option != null}
        title={option?.name.trim() || t('menuEdit.option')}
        closeLabel={t('common.done')}
        onClose={() => setOptionAt(null)}
        testID="group-option-sheet"
      >
        {option && optionAt != null ? (
          <View style={{ gap: tokens.space.md }}>
            <FoodTypeChips
              value={option.foodType}
              onChange={(foodType) => changeOption(optionAt, { foodType })}
              testID="group-option-food"
            />
            <ListCard>
              <ToggleRow
                label={t('menuEdit.available')}
                line={t('menuEdit.availableLine')}
                value={option.available}
                onChange={(available) => changeOption(optionAt, { available })}
                onLabel={t('menuEdit.yes')}
                offLabel={t('cafe.soldOut')}
                offTone="danger"
                testID="group-option-available"
              />
              <ListRow
                icon="trash"
                label={t('menuEdit.removeOption')}
                onPress={() => {
                  const at = optionAt;
                  setOptionAt(null);
                  form.clearAll();
                  change(
                    withMax(
                      { ...draft, options: draft.options.filter((_, j) => j !== at) },
                      draft.max,
                    ),
                  );
                }}
                last
                testID="group-option-remove"
              />
            </ListCard>
            <PrimaryButton
              label={t('common.done')}
              onPress={() => setOptionAt(null)}
              testID="group-option-done"
            />
          </View>
        ) : null}
      </BottomSheet>
      <BottomSheet
        visible={more}
        title={base?.name ?? ''}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        testID="group-more-sheet"
      >
        <ListCard>
          <ListRow
            icon="trash"
            label={t('menuEdit.deleteGroup')}
            onPress={() => {
              setMore(false);
              setDeleting(true);
            }}
            last
            testID="group-delete"
          />
        </ListCard>
      </BottomSheet>
      <ConfirmSheet
        visible={deleting}
        question={t('menuEdit.deleteGroupAsk', { name: base?.name ?? '' })}
        explanation={
          usedBy.length > 0
            ? t('menuEdit.deleteGroupUsed', { names: usedBy.join(', ') })
            : t('menuEdit.deleteGroupLine')
        }
        confirmLabel={t('menuEdit.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
        testID="group-delete-ask"
      />
      <ConfirmSheet
        visible={guard.asking}
        question={t('menuEdit.leaveAsk')}
        explanation={t('menuEdit.leaveLine')}
        confirmLabel={t('menuEdit.leave')}
        cancelLabel={t('menuEdit.keepEditing')}
        onConfirm={guard.leave}
        onCancel={guard.stay}
        testID="group-leave"
      />
    </Screen>
  );
}
