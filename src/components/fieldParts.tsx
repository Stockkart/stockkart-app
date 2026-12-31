/**
 * The parts every form field shares, so a text field, a picker and a date field that sit side by
 * side have the same metrics: the label above the box (`secondary`, `textSecondary`, 4 dp gap),
 * a 56 dp box (`radius.field`, 1 dp `borderStrong`; 2 dp `brand` focused, 2 dp `danger` on
 * error) and one line under it: the error in `danger` (a live region) or the helper.
 *
 * The label is ordinary text in the normal flow, so it wraps above the box at any width and can
 * never cover the value or cross the border. `labelMinLines` reserves room for that many label
 * lines, so two fields in one row keep their boxes level when only one label wraps.
 */
import type { ReactNode, Ref } from 'react';
import { View, type ViewStyle } from 'react-native';

import { typeScale, useTheme, type ThemeTokens } from '../theme';
import { AppText } from './AppText';
import { INPUT_HEIGHT } from './layout';

/** Outline widths: resting, and focused / error. */
export const FIELD_OUTLINE = 1;
export const FIELD_OUTLINE_ACTIVE = 2;

/** The box of a field: height, radius, outline and fill. Padding is the caller's. */
export function fieldBox(
  tokens: ThemeTokens,
  state: { error?: boolean; focused?: boolean } = {},
): ViewStyle {
  const active = Boolean(state.error || state.focused);
  return {
    minHeight: INPUT_HEIGHT,
    borderRadius: tokens.radius.field,
    borderWidth: active ? FIELD_OUTLINE_ACTIVE : FIELD_OUTLINE,
    borderColor: state.error
      ? tokens.color.danger
      : state.focused
      ? tokens.color.brand
      : tokens.color.borderStrong,
    backgroundColor: tokens.color.bgElevated,
  };
}

export interface FieldShellProps {
  label: string;
  /** Room kept for this many label lines (default 1); set 2 on both fields of a row if one wraps. */
  labelMinLines?: number;
  error?: string;
  helper?: string;
  /** Hides the visible label from TalkBack (the control announces it itself). */
  labelHidden?: boolean;
  /** A ref on the field's outer view: `useFormErrors` scrolls to it. */
  anchorRef?: Ref<View>;
  testID?: string;
  children: ReactNode;
}

/** Label above, the control (`children`), then the error or helper line. */
export function FieldShell({
  label,
  labelMinLines = 1,
  error,
  helper,
  labelHidden = false,
  anchorRef,
  testID,
  children,
}: FieldShellProps) {
  const { tokens } = useTheme();
  return (
    <View
      ref={anchorRef}
      collapsable={false}
      style={{ marginBottom: tokens.space.md, gap: tokens.space.xs }}
      testID={testID}
    >
      <View
        importantForAccessibility={labelHidden ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={labelHidden}
        style={{
          minHeight: labelMinLines > 1 ? labelMinLines * typeScale.secondary.lineHeight : undefined,
          justifyContent: 'flex-end',
        }}
        testID={testID ? `${testID}-label` : undefined}
      >
        <AppText variant="secondary" color="textSecondary">
          {label}
        </AppText>
      </View>
      {children}
      {error ? (
        <AppText
          variant="secondary"
          color="danger"
          accessibilityLiveRegion="polite"
          testID={testID ? `${testID}-error` : undefined}
        >
          {error}
        </AppText>
      ) : helper ? (
        <AppText
          variant="secondary"
          color="textSecondary"
          testID={testID ? `${testID}-helper` : undefined}
        >
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

export interface FieldRowProps {
  children: ReactNode;
  /**
   * How the row shares its width: `equal` (default) gives every child the same share; a list of
   * numbers gives shares in that ratio (`[2, 1]`: the first child twice as wide).
   */
  shares?: 'equal' | readonly number[];
  testID?: string;
}

/**
 * Two fields side by side (never three: a third does not fit a 320 dp phone). Children are
 * `FormField` / `PickerField`; they share the label style and box height, so they line up.
 */
export function FieldRow({ children, shares = 'equal', testID }: FieldRowProps) {
  const { tokens } = useTheme();
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean) as ReactNode[];
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm + 4 }}
      testID={testID}
    >
      {items.map((child, index) => (
        <View
          key={index}
          style={{ flex: shares === 'equal' ? 1 : shares[index] ?? 1, minWidth: 0 }}
        >
          {child}
        </View>
      ))}
    </View>
  );
}
