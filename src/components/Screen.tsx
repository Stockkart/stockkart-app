/**
 * The frame every screen draws in: the safe area, `bgCanvas`, 16 dp
 * padding, an optional title (`title` role, a TalkBack header), the content (scrolling when
 * `scroll` is set, so a form stays reachable with the keyboard up) and one `footer` slot pinned to
 * the bottom for the screen's primary button.
 *
 * `header` is a full-bleed slot above the padded body for a band that sits flush with the status
 * bar: it is drawn edge to edge and carries the top inset
 * itself, so the body below it keeps only its 16 dp padding. Scrolling content fills at least the
 * viewport (`flexGrow`), so a screen may centre a child with `flex: 1` (Waiting's card) and still
 * scroll when the text grows past the window.
 *
 * `onBack` gives the screen the top bar: a back arrow and the title, fixed above
 * the body (outside the scroll view) and carrying the top inset, so the title is not repeated in
 * the body. Every screen below Home sets it; Home and the sign-in / join steps do not.
 *
 * The pinned footer has a hairline (`borderDefault`) on top and the page colour behind it, so
 * content scrolling under it reads as "continues below", not as a row cut in half; the scrolling
 * content ends with extra room so its last row clears the footer. `footerFlush` drops the
 * hairline for a screen whose content never scrolls under the footer. `scrollRef` hands the
 * scroll view to `useFormErrors`, which scrolls to the first field with a message.
 */
import type { ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { SCREEN_PADDING } from './layout';
import { TopBar, type TopBarAction } from './TopBar';

export interface ScreenProps {
  title?: string;
  /** Content scrolls (forms, lists). Off by default so a fixed layout cannot scroll by accident. */
  scroll?: boolean;
  /** A full-bleed band above the body, flush with the status bar (it adds the top inset itself). */
  header?: ReactNode;
  /** The primary button slot, pinned to the bottom above the safe area. */
  footer?: ReactNode;
  /** No hairline above the footer (content that never scrolls under it). */
  footerFlush?: boolean;
  /** The scroll view (needs `scroll`): `useFormErrors().scrollRef` goes here. */
  scrollRef?: Ref<ScrollView>;
  /** Draws the top bar with a back arrow and the title. */
  onBack?: () => void;
  /** The back arrow's test id. */
  backTestID?: string;
  /** An icon button at the right of the top bar (needs `onBack`). */
  action?: TopBarAction;
  testID?: string;
  children?: ReactNode;
}

export function Screen({
  title,
  scroll = false,
  header,
  footer,
  footerFlush = false,
  scrollRef,
  onBack,
  backTestID,
  action,
  testID,
  children,
}: ScreenProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const bar = onBack ? (
    <TopBar
      title={title}
      onBack={onBack}
      action={action}
      backTestID={backTestID}
      testID={testID ? `${testID}-top-bar` : undefined}
    />
  ) : null;
  const padding = {
    paddingTop: header || bar ? SCREEN_PADDING : insets.top + SCREEN_PADDING,
    paddingLeft: insets.left + SCREEN_PADDING,
    paddingRight: insets.right + SCREEN_PADDING,
  };
  const heading =
    title && !bar ? (
      <AppText variant="title" accessibilityRole="header" style={{ marginBottom: tokens.space.md }}>
        {title}
      </AppText>
    ) : null;

  const body = header ? (
    <>
      {header}
      <View style={[styles.body, padding]} testID={testID ? `${testID}-body` : undefined}>
        {heading}
        {children}
      </View>
    </>
  ) : (
    <>
      {heading}
      {children}
    </>
  );

  return (
    <View style={[styles.root, { backgroundColor: tokens.color.bgCanvas }]} testID={testID}>
      {bar}
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          style={styles.body}
          contentContainerStyle={[
            styles.grow,
            header ? null : padding,
            { paddingBottom: footer ? tokens.space.lg : SCREEN_PADDING },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.body, header ? null : padding]}>{body}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingLeft: insets.left + SCREEN_PADDING,
            paddingRight: insets.right + SCREEN_PADDING,
            paddingTop: tokens.space.sm + tokens.space.xs,
            paddingBottom: insets.bottom + SCREEN_PADDING,
            backgroundColor: tokens.color.bgCanvas,
            borderTopWidth: footerFlush ? 0 : 1,
            borderTopColor: tokens.color.borderDefault,
          }}
          testID={testID ? `${testID}-footer` : undefined}
        >
          {footer}
        </View>
      ) : (
        <View style={{ height: insets.bottom }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1 },
  grow: { flexGrow: 1 },
});
