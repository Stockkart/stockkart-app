/**
 * Choose a portion and extras for one dish, in a bottom sheet: portions as one-pick rows with their
 * prices, then each extras group ("Choose 1" as one-pick rows, "Up to N" as tick rows; sold-out
 * options greyed and not tappable). "Add" is on once a portion is chosen and every required group
 * has its picks (web `ExtrasDialog.tsx`); it shows the menu's own price for reading, the bill's
 * total still comes from the server. The reference it adds is built by `menuView.choiceRef`.
 */
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import type { ExtraGroup, MenuItem } from '../../api/cafeContracts';
import { AppText, BottomSheet, Icon, PrimaryButton } from '../../components';
import { dotJoin } from '../../lib/text';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { useTheme } from '../../theme';
import {
  canAdd,
  choicePrice,
  choiceRef,
  dishGroups,
  emptyChoices,
  isSingle,
  needed,
  optionAvailable,
  toggle,
} from './menuView';

export interface ChoiceSheetProps {
  dish: MenuItem;
  groups: readonly ExtraGroup[];
  onAdd: (sellableRef: string) => void;
  onClose: () => void;
}

export function ChoiceSheet({ dish, groups, onAdd, onClose }: ChoiceSheetProps) {
  const { tokens } = useTheme();
  const [choices, setChoices] = useState(() => emptyChoices(dish));
  const own = dishGroups(dish, groups);
  const ready = canAdd(dish, own, choices);
  const [tried, setTried] = useState(false);
  const rates = dish.rates ?? [];

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID="choice"
      title={dish.name}
    >
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: tokens.space.md }}>
        {rates.length > 0 ? (
          <View style={{ gap: tokens.space.xs }} accessibilityRole="radiogroup">
            <AppText variant="secondary" color="textSecondary">
              {t('cafe.choosePortion')}
            </AppText>
            {rates.map((rate) => (
              <PickRow
                key={rate.id}
                label={rate.name}
                price={rupees(rate.price)}
                picked={choices.portionId === rate.id}
                single
                onPress={() => setChoices({ ...choices, portionId: rate.id })}
                testID={`choice-portion-${rate.id}`}
              />
            ))}
          </View>
        ) : null}
        {own.map((group) => (
          <View key={group.id} style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary">
              {dotJoin(
                group.name,
                isSingle(group) ? t('cafe.chooseOne') : t('cafe.upTo', { count: group.max }),
                needed(group) > 0 ? t('cafe.required') : null,
              )}
            </AppText>
            {group.options.map((option) => {
              const available = optionAvailable(option);
              const extra = option.price
                ? t('cafe.plusPrice', { price: rupees(option.price) })
                : '';
              return (
                <PickRow
                  key={option.id}
                  label={option.name}
                  price={available ? extra : t('cafe.soldOut')}
                  picked={(choices.picks[group.id] ?? []).includes(option.id)}
                  single={isSingle(group)}
                  disabled={!available}
                  onPress={() => setChoices(toggle(choices, group, option.id))}
                  testID={`choice-${group.id}-${option.id}`}
                />
              );
            })}
          </View>
        ))}
      </ScrollView>
      <View style={{ gap: tokens.space.sm, paddingTop: tokens.space.md }}>
        {tried && !ready ? (
          <AppText
            variant="secondary"
            color="danger"
            accessibilityLiveRegion="polite"
            testID="choice-problem"
          >
            {rates.length > 0 && !choices.portionId
              ? t('cafe.choosePortionFirst')
              : t('cafe.chooseRequiredFirst')}
          </AppText>
        ) : null}
        <PrimaryButton
          label={t('cafe.addPrice', { price: rupees(choicePrice(dish, own, choices)) })}
          onPress={() => (ready ? onAdd(choiceRef(dish, choices)) : setTried(true))}
          testID="choice-add"
        />
      </View>
    </BottomSheet>
  );
}

function PickRow({
  label,
  price,
  picked,
  single,
  disabled = false,
  onPress,
  testID,
}: {
  label: string;
  price: string;
  picked: boolean;
  single: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityState={{ checked: picked, disabled }}
      accessibilityLabel={price ? `${label}, ${price}` : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.sm,
        paddingHorizontal: tokens.space.md,
        borderRadius: tokens.radius.field,
        borderWidth: 1,
        borderColor: picked ? tokens.color.brand : tokens.color.borderStrong,
        backgroundColor: picked ? tokens.color.brandSoft : tokens.color.bgElevated,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
      testID={testID}
    >
      <Icon
        name={picked ? 'check' : single ? 'foodMark' : 'plus'}
        size={18}
        color={picked ? 'brand' : 'textSecondary'}
      />
      <AppText style={{ flex: 1 }}>{label}</AppText>
      <AppText color="textSecondary">{price}</AppText>
    </Pressable>
  );
}
