/**
 * Small pieces the menu editor's screens share: the food mark, a dish's photo or initials, an
 * On / Off row, the kitchen station picker and a count stepper row.
 */
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import type { FoodType } from '../../../api/cafeContracts';
import type { SaveFoodType } from '../../../api/cafeMenuContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  ChoiceChips,
  FormField,
  Icon,
  OptionSheet,
  PickerField,
  PrimaryButton,
  QuantityStepper,
  type Choice,
  type Option,
} from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';
import type { ColorToken } from '../../../theme/tokens';
import { dishInitials, NEW_STATION, NO_TICKET, stationLabel } from './dishForm';

const FOOD_COLOR: Record<FoodType, ColorToken> = {
  VEG: 'success',
  EGG: 'warning',
  NON_VEG: 'danger',
};
const MARK = 14;

export function FoodMark({ food }: { food: FoodType | null | undefined }) {
  return food ? <Icon name="foodMark" size={MARK} color={FOOD_COLOR[food]} /> : null;
}

const FOOD_CHOICES: readonly Choice<SaveFoodType>[] = [
  { value: 'VEG', label: t('menuEdit.veg') },
  { value: 'EGG', label: t('menuEdit.egg') },
  { value: 'NON_VEG', label: t('menuEdit.nonVeg') },
  { value: 'NONE', label: t('menuEdit.foodNotSet') },
];

/** Veg / Egg / Non-veg / Not set. */
export function FoodTypeChips({
  value,
  onChange,
  testID,
}: {
  value: SaveFoodType;
  onChange: (value: SaveFoodType) => void;
  testID: string;
}) {
  return (
    <ChoiceChips
      choices={FOOD_CHOICES}
      value={value}
      onChange={onChange}
      label={t('menuEdit.foodType')}
      testID={testID}
    />
  );
}

/** The dish's photo (fetched with the session's headers), or its initials on a soft tile. */
export function DishThumb({
  name,
  photoKey,
  size,
  testID,
}: {
  name: string;
  photoKey?: string | null;
  size: number;
  testID?: string;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const frame = {
    width: size,
    height: size,
    borderRadius: tokens.radius.lg,
    backgroundColor: tokens.color.brandSoft,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
  };
  if (photoKey && failed !== photoKey) {
    const source = client.menuPhoto(photoKey);
    return (
      <View style={frame}>
        <Image
          source={{ uri: source.url, headers: source.headers }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          accessibilityLabel={t('menuEdit.photoOf', { name })}
          onError={() => setFailed(photoKey)}
          testID={testID ? `${testID}-photo` : undefined}
        />
      </View>
    );
  }
  return (
    <View style={frame} accessibilityElementsHidden importantForAccessibility="no">
      <AppText variant={size > 48 ? 'heading' : 'secondary'} color="brand">
        {dishInitials(name)}
      </AppText>
    </View>
  );
}

export interface ToggleRowProps {
  label: string;
  line?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  /** The pill's words when they are not On / Off ("On sale" / "Sold out"). */
  onLabel?: string;
  offLabel?: string;
  offTone?: 'neutral' | 'danger';
  busy?: boolean;
  last?: boolean;
  testID: string;
}

/** One on / off choice: the whole row is the switch, the state is a pill at its end. */
export function ToggleRow({
  label,
  line,
  value,
  onChange,
  onLabel,
  offLabel,
  offTone = 'neutral',
  busy,
  last,
  testID,
}: ToggleRowProps) {
  const { tokens } = useTheme();
  const state = value ? onLabel ?? t('menuEdit.on') : offLabel ?? t('menuEdit.off');
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, busy: busy === true }}
      accessibilityLabel={t('menuEdit.switchLabel', { name: label, state })}
      disabled={busy === true}
      onPress={() => onChange(!value)}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.md,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm + tokens.space.xs,
        opacity: busy ? 0.5 : pressed ? 0.85 : 1,
        ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
      })}
      testID={testID}
    >
      <View style={{ flex: 1, minWidth: 0, gap: tokens.space.xs }}>
        <AppText>{label}</AppText>
        {line ? (
          <AppText variant="secondary" color="textSecondary">
            {line}
          </AppText>
        ) : null}
      </View>
      <Chip label={state} tone={value ? 'success' : offTone} testID={`${testID}-state`} />
    </Pressable>
  );
}

/** A number picked with − and + ("Can pick at most 2"). */
export function CountRow({
  label,
  line,
  value,
  onChange,
  testID,
}: {
  label: string;
  line?: string;
  value: number;
  onChange: (value: number) => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.md,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm,
      }}
      testID={testID}
    >
      <View style={{ flex: 1, minWidth: 0, gap: tokens.space.xs }}>
        <AppText>{label}</AppText>
        {line ? (
          <AppText variant="secondary" color="textSecondary">
            {line}
          </AppText>
        ) : null}
      </View>
      <QuantityStepper
        quantity={value}
        onMinus={() => onChange(value - 1)}
        onPlus={() => onChange(value + 1)}
        minusLabel={t('menuEdit.fewer', { name: label })}
        plusLabel={t('menuEdit.more', { name: label })}
        testID={`${testID}-step`}
      />
    </View>
  );
}

/**
 * Where a dish's kitchen ticket goes (web `StationSelect`): Kitchen, a station the menu already
 * uses, "No ticket" (billed, nothing printed: a bottle from the fridge), or a new station typed
 * here. Stations are kept in capitals, as the server groups them.
 */
export function StationField({
  value,
  stations,
  onChange,
  label,
  helper,
  testID,
}: {
  value: string;
  stations: readonly string[];
  onChange: (station: string) => void;
  label: string;
  helper?: string;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const known = value !== '' && value !== NO_TICKET && !stations.includes(value) ? [value] : [];
  const options: Option[] = [
    { value: '', label: t('menuEdit.stationKitchen') },
    ...[...stations, ...known].map((s) => ({ value: s, label: s })),
    { value: NO_TICKET, label: t('menuEdit.stationNone'), line: t('menuEdit.stationNoneLine') },
    { value: NEW_STATION, label: t('menuEdit.stationNew') },
  ];

  function add() {
    const next = draft.trim().toUpperCase();
    if (next === '') {
      setProblem(t('menuEdit.needStationName'));
      return;
    }
    onChange(next === 'KITCHEN' ? '' : next);
    setAdding(false);
    setDraft('');
  }

  return (
    <>
      <PickerField
        label={label}
        value={stationLabel(value)}
        placeholder={t('menuEdit.stationKitchen')}
        helper={helper}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <OptionSheet
        visible={open}
        title={label}
        options={options}
        value={value}
        onPick={(picked) => {
          setOpen(false);
          if (picked === NEW_STATION) {
            setProblem(undefined);
            setAdding(true);
          } else onChange(picked);
        }}
        onCancel={() => setOpen(false)}
        testID={`${testID}-sheet`}
      />
      <BottomSheet
        visible={adding}
        title={t('menuEdit.stationNew')}
        closeLabel={t('common.cancel')}
        onClose={() => setAdding(false)}
        testID={`${testID}-new`}
      >
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('menuEdit.stationName')}
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              setProblem(undefined);
            }}
            placeholder={t('menuEdit.stationNameHint')}
            autoCapitalize="characters"
            autoFocus
            error={problem}
            onSubmitEditing={add}
            testID={`${testID}-new-name`}
          />
          <PrimaryButton
            label={t('menuEdit.useStation')}
            onPress={add}
            testID={`${testID}-new-save`}
          />
        </View>
      </BottomSheet>
    </>
  );
}
