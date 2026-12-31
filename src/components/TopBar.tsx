/**
 * The bar at the top of every screen below Home: a back arrow at the left and the
 * screen's title next to it, flat on `bgCanvas` with a 1 dp `borderDefault` line underneath. It
 * carries the status-bar inset itself and stays put while the body scrolls (`Screen` draws it
 * outside the scroll view). The back arrow is a 48 × 48 dp button that TalkBack reads as "Back";
 * the title is the screen's header. Titles are short by design ("Add product", never a product's
 * name); one that is long anyway is drawn a size smaller and wraps, and the bar never grows past
 * two lines of it (TalkBack still reads the whole title). An optional `action`
 * is one more 48 × 48 dp icon button at the right (My pay's show / hide amounts eye), read by its
 * label. The phone's own back gesture is handled by the navigator (`backAction`), not here.
 *
 * `moreAction(onPress)` is the one "more actions" button of a top bar: vertical dots
 * (`MORE_ACTIONS_ICON`), read as "More". Every screen that opens a menu from the bar uses it.
 */
import { PixelRatio, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { TEXT_SCALING, typeScale, useTheme } from '../theme';
import { AppText } from './AppText';
import type { IconName } from './Icon';
import { IconButton } from './IconButton';
import { SCREEN_PADDING } from './layout';

/** The icon button at the right of the bar. */
export interface TopBarAction {
  icon: IconName;
  /** TalkBack text: what a tap does ("Hide amounts"). */
  label: string;
  onPress: () => void;
  testID?: string;
}

export interface TopBarProps {
  title?: string;
  onBack: () => void;
  action?: TopBarAction;
  /** The back button's test id; the screens keep the ids their "Back" text buttons had. */
  backTestID?: string;
  testID?: string;
}

/** The back arrow's glyph size inside its 48 dp button. */
export const TOP_BAR_ICON_SIZE = 22;

/** The glyph every "more actions" button of a top bar uses: vertical dots. */
export const MORE_ACTIONS_ICON: IconName = 'moreActions';

/** The standard "more actions" button: `<Screen action={moreAction(() => setMore(true))} />`. */
export function moreAction(onPress: () => void, testID?: string): TopBarAction {
  return { icon: MORE_ACTIONS_ICON, label: t('common.moreActions'), onPress, testID };
}

/** A title longer than this is drawn in `body` weight-bold instead of `heading`. */
export const LONG_TITLE = 24;

/** The most lines of title the bar makes room for. */
const TITLE_MAX_LINES = 2;

export function TopBar({ title, onBack, action, backTestID, testID }: TopBarProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const long = (title?.length ?? 0) > LONG_TITLE;
  const lineHeight = long ? typeScale.body.lineHeight : typeScale.heading.lineHeight;
  const fontScale = Math.min(PixelRatio.getFontScale(), TEXT_SCALING.maxFontSizeMultiplier);
  return (
    <View
      style={{
        backgroundColor: tokens.color.bgCanvas,
        borderBottomWidth: 1,
        borderBottomColor: tokens.color.borderDefault,
        paddingTop: insets.top + tokens.space.xs,
        paddingBottom: tokens.space.xs,
        paddingLeft: insets.left + SCREEN_PADDING - tokens.space.sm,
        paddingRight: insets.right + SCREEN_PADDING - (action ? tokens.space.sm : 0),
        flexDirection: 'row',
        alignItems: 'center',
      }}
      testID={testID}
    >
      <IconButton
        icon="back"
        label={t('common.back')}
        onPress={onBack}
        size={TOP_BAR_ICON_SIZE}
        testID={backTestID}
      />
      {title ? (
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={title}
          style={{
            flex: 1,
            minWidth: 0,
            marginLeft: tokens.space.xs,
            maxHeight: Math.ceil(TITLE_MAX_LINES * lineHeight * fontScale),
            overflow: 'hidden',
          }}
        >
          <AppText
            variant={long ? 'body' : 'heading'}
            style={long ? { fontFamily: typeScale.heading.fontFamily } : undefined}
            testID={testID ? `${testID}-title` : undefined}
          >
            {title}
          </AppText>
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {action ? (
        <IconButton
          icon={action.icon}
          label={action.label}
          onPress={action.onPress}
          size={TOP_BAR_ICON_SIZE}
          testID={action.testID}
        />
      ) : null}
    </View>
  );
}
