/**
 * The bottom sheet every sheet is drawn in: `bgElevated` with a 20 dp top radius
 * (`radius.card`), over a dark scrim (`scrim`, the same black in both themes, so the page behind
 * always gets darker). Tapping the scrim or pressing hardware back closes it (`onClose`).
 *
 * Every sheet has the same header: the `title` (a TalkBack header) at the left and a close (X)
 * button at the right, read as `closeLabel`. A sheet that passes no `title` still gets the close
 * button on its own row. Only a sheet that shows its own Cancel button (`ConfirmSheet`) turns the
 * X off with `closeButton={false}`. The content under the header is the caller's; the main action
 * of a sheet is a `PrimaryButton`, like on a screen.
 *
 * Built on React Native's `Modal` (no extra dependency). The sheet slides up over
 * `useMotionDuration()` ms: 200 ms by default, 0 when the phone's "reduce motion" is on.
 * `Modal`'s own animation is off so this is the only motion.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';

import { duration, easing, useMotionDuration, useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

export interface BottomSheetProps {
  visible: boolean;
  /** TalkBack text of the close button and of the scrim, which both close the sheet. */
  closeLabel: string;
  onClose: () => void;
  /** The sheet's heading, drawn in the header row next to the close button. */
  title?: string;
  /** The X at the top right (default on). Off only when the sheet has its own Cancel button. */
  closeButton?: boolean;
  children: ReactNode;
  testID?: string;
}

/** How far below the screen's edge the sheet starts its slide, in dp. */
const SHEET_TRAVEL = 320;

/** The close glyph's size inside its 48 dp button. */
const CLOSE_ICON = 22;

export function BottomSheet({
  visible,
  closeLabel,
  onClose,
  title,
  closeButton = true,
  children,
  testID,
}: BottomSheetProps) {
  const { tokens } = useTheme();
  const motion = useMotionDuration(duration.standard);
  const slide = useRef(new Animated.Value(SHEET_TRAVEL)).current;

  useEffect(() => {
    if (!visible) {
      slide.setValue(SHEET_TRAVEL);
      return;
    }
    const animation = Animated.timing(slide, {
      toValue: 0,
      duration: motion,
      easing,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, motion, slide]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: tokens.color.scrim }]}
          testID={testID ? `${testID}-backdrop` : undefined}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: tokens.color.bgElevated,
              borderTopLeftRadius: tokens.radius.card,
              borderTopRightRadius: tokens.radius.card,
              padding: tokens.space.lg,
              transform: [{ translateY: slide }],
            },
          ]}
          testID={testID ? `${testID}-panel` : undefined}
        >
          {title || closeButton ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                marginBottom: tokens.space.sm,
                // The X is a 48 dp target; pull it into the sheet's padding so its glyph lines up
                // with the content's right edge and the title's first line.
                marginTop: closeButton ? -tokens.space.sm : 0,
                marginRight: closeButton ? -tokens.space.sm - tokens.space.xs : 0,
              }}
              testID={testID ? `${testID}-header` : undefined}
            >
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingTop: closeButton ? tokens.space.sm + 3 : 0,
                  paddingRight: tokens.space.sm,
                }}
              >
                {title ? (
                  <AppText
                    variant="heading"
                    accessibilityRole="header"
                    testID={testID ? `${testID}-title` : undefined}
                  >
                    {title}
                  </AppText>
                ) : null}
              </View>
              {closeButton ? (
                <IconButton
                  icon="close"
                  label={closeLabel}
                  onPress={onClose}
                  size={CLOSE_ICON}
                  color="textSecondary"
                  testID={testID ? `${testID}-close` : undefined}
                />
              ) : null}
            </View>
          ) : null}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Scrim dim: dark enough to read as a layer in both themes, the screen behind still visible. */
const BACKDROP_OPACITY = 0.5;

/** The sheet never covers the whole screen: the dimmed screen behind stays in view. */
const SHEET_MAX_HEIGHT = '85%';

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, opacity: BACKDROP_OPACITY },
  sheet: { width: '100%', maxHeight: SHEET_MAX_HEIGHT },
});
