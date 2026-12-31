/**
 * A page as a tile: its icon in a tinted circle with its name under it, centred. `PageGrid` lays
 * tiles out a fixed number per row (3 in the Menu, 4 for Home's shortcuts); a name that does not
 * fit one line wraps inside its tile, and a row is as tall as its tallest tile. A tile is a
 * button at least 48 dp each way.
 */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Icon, MIN_TOUCH, type IconName } from '../../components';
import { useTheme } from '../../theme';

export interface PageTileProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Tiles per row of the grid it sits in. */
  columns: 3 | 4;
  /** TalkBack text when the label alone does not say what a tap does. */
  accessibilityLabel?: string;
  /** In the shortcut chooser: whether the page is chosen (a filled circle). Leave out elsewhere. */
  selected?: boolean;
  testID?: string;
}

const CIRCLE = 44;
const GLYPH = 22;
const PRESSED_OPACITY = 0.6;
/**
 * A quarter-row tile is about 70 dp wide on a 320 dp phone: its name is drawn at the tab labels'
 * size and the tile keeps almost no side padding, so a word like "Customers" stays on one line.
 */
const SMALL_LABEL = 12;
const LABEL = 14;
const LABEL_LINE = 18;

export function PageTile({
  icon,
  label,
  onPress,
  columns,
  accessibilityLabel,
  selected,
  testID,
}: PageTileProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: columns === 3 ? '33.33%' : '25%',
        minHeight: MIN_TOUCH,
        alignItems: 'center',
        gap: tokens.space.xs + 2,
        paddingVertical: tokens.space.sm + 2,
        paddingHorizontal: columns === 4 ? 1 : tokens.space.xs,
        borderRadius: tokens.radius.lg,
        opacity: pressed ? PRESSED_OPACITY : 1,
      })}
      testID={testID}
    >
      <View
        style={{
          width: CIRCLE,
          height: CIRCLE,
          borderRadius: CIRCLE / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? tokens.color.brand : tokens.color.brandSoft,
        }}
      >
        <Icon name={icon} size={GLYPH} color={selected ? 'textInverse' : 'brand'} />
      </View>
      <AppText
        variant="secondary"
        align="center"
        style={{
          fontSize: columns === 4 ? SMALL_LABEL : LABEL,
          lineHeight: LABEL_LINE,
          alignSelf: 'stretch',
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/** Tiles in rows, inside a card or on the page. */
export function PageGrid({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }} testID={testID}>
      {children}
    </View>
  );
}
