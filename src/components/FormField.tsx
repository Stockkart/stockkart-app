/**
 * A labelled input: the label above a 56 dp box on `bgElevated` with `radius.field` and a 1 dp
 * `borderStrong` outline (2 dp `brand` while focused, 2 dp `danger` on error). Under it either the
 * error in `danger` or the helper line in `textSecondary`. The same shell as `PickerField`
 * (`fieldParts.tsx`), so a text field and a picker in one row line up.
 *
 * The label is ordinary wrapping text above the box: it can never cover the value or cross the
 * border, at any width or font size. `labelPosition="inside"` keeps the label inside the box, on
 * its own line above the value (still in the normal flow), for a lone field where a more compact
 * look is wanted; never mix the two positions in one row.
 *
 * The input announces the label to TalkBack and the error or helper as its hint; the error line is
 * a live region so a validation message is read when it appears. The text follows the phone's
 * font-size setting like every other text.
 *
 * `numeric` asks for the number keyboard (`"decimal"` for money and quantities, `"whole"` for
 * counts). `inputRef` and `useFieldChain()` make the keyboard's Next move to the next field.
 */
import { useState, type Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { TEXT_SCALING, typeScale, useTheme } from '../theme';
import { AppText } from './AppText';
import { fieldBox, FieldShell, FIELD_OUTLINE_ACTIVE } from './fieldParts';

export interface FormFieldProps
  extends Pick<
    TextInputProps,
    | 'value'
    | 'onChangeText'
    | 'onSubmitEditing'
    | 'onFocus'
    | 'onBlur'
    | 'placeholder'
    | 'keyboardType'
    | 'inputMode'
    | 'autoCapitalize'
    | 'autoComplete'
    | 'autoCorrect'
    | 'autoFocus'
    | 'secureTextEntry'
    | 'returnKeyType'
    | 'submitBehavior'
    | 'selectTextOnFocus'
    | 'maxLength'
    | 'editable'
    | 'textContentType'
    | 'multiline'
  > {
  label: string;
  /** Shown under the input in `danger`; replaces the helper while present. */
  error?: string;
  /** Shown under the input in `textSecondary` when there is no error. */
  helper?: string;
  /** `above` (default): the label over the box, like `PickerField`. `inside`: within the box. */
  labelPosition?: 'above' | 'inside';
  /** Room kept for this many label lines, so two fields in a row stay level (`above` only). */
  labelMinLines?: number;
  /** The number keyboard: `decimal` (money, quantity) or `whole` (counts). */
  numeric?: 'decimal' | 'whole';
  /** A short unit drawn inside the box before the value ("₹"). */
  prefix?: string;
  /** A short unit drawn inside the box after the value ("kg", "%"). */
  suffix?: string;
  /** The input itself, to focus it (`useFieldChain` passes this). */
  inputRef?: Ref<TextInput>;
  /** The field's outer view, to scroll to it (`useFormErrors` passes this). */
  anchorRef?: Ref<View>;
  testID?: string;
}

/** The keyboard a `numeric` field asks for. */
export function numericKeyboard(
  numeric: 'decimal' | 'whole' | undefined,
): Pick<TextInputProps, 'keyboardType' | 'inputMode'> {
  if (numeric === 'decimal') return { keyboardType: 'decimal-pad', inputMode: 'decimal' };
  if (numeric === 'whole') return { keyboardType: 'number-pad', inputMode: 'numeric' };
  return {};
}

/**
 * Whether an `inside` label is drawn small: focused, or holding text. Kept for callers of the
 * earlier floating label; the label no longer moves over the value.
 */
export function labelFloats(focused: boolean, value: string | undefined): boolean {
  return focused || (value !== undefined && value.length > 0);
}

export function FormField({
  label,
  error,
  helper,
  labelPosition = 'above',
  labelMinLines,
  numeric,
  prefix,
  suffix,
  inputRef,
  anchorRef,
  testID,
  editable = true,
  placeholder,
  onFocus,
  onBlur,
  value,
  keyboardType,
  inputMode,
  multiline,
  ...input
}: FormFieldProps) {
  const { tokens } = useTheme();
  const [focused, setFocused] = useState(false);
  const under = error ?? helper;
  const inside = labelPosition === 'inside';
  const box = fieldBox(tokens, { error: Boolean(error), focused });
  const keyboard = numericKeyboard(numeric);
  // The outline grows from 1 to 2 dp on focus; the padding shrinks by the same, so nothing moves.
  const edge = tokens.space.md - (box.borderWidth === FIELD_OUTLINE_ACTIVE ? 1 : 0);

  const field = (
    <View
      style={{
        ...box,
        flexDirection: inside ? 'column' : 'row',
        alignItems: inside ? 'stretch' : 'center',
        justifyContent: 'center',
        paddingHorizontal: edge,
        paddingVertical: inside ? tokens.space.xs : 0,
        opacity: editable ? 1 : 0.6,
      }}
      testID={testID ? `${testID}-box` : undefined}
    >
      {inside ? (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ pointerEvents: 'none' }}
          testID={testID ? `${testID}-label` : undefined}
        >
          <AppText variant="secondary" color="textSecondary">
            {label}
          </AppText>
        </View>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'stretch',
          flex: inside ? undefined : 1,
        }}
      >
        {prefix ? (
          <AppText color="textSecondary" style={{ marginRight: tokens.space.xs }}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          {...TEXT_SCALING}
          {...input}
          ref={inputRef}
          value={value}
          editable={editable}
          multiline={multiline}
          keyboardType={keyboardType ?? keyboard.keyboardType}
          inputMode={inputMode ?? keyboard.inputMode}
          placeholder={placeholder}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          accessibilityLabel={label}
          accessibilityHint={under}
          accessibilityState={{ disabled: !editable }}
          placeholderTextColor={tokens.color.textMuted}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: inside ? typeScale.body.lineHeight : undefined,
            alignSelf: 'stretch',
            padding: 0,
            paddingVertical: multiline ? tokens.space.sm + 4 : 0,
            color: tokens.color.textPrimary,
            fontSize: typeScale.body.fontSize,
            fontFamily: typeScale.body.fontFamily,
            textAlignVertical: multiline ? 'top' : 'center',
          }}
          testID={testID ? `${testID}-input` : undefined}
        />
        {suffix ? (
          <AppText color="textSecondary" style={{ marginLeft: tokens.space.xs }}>
            {suffix}
          </AppText>
        ) : null}
      </View>
    </View>
  );

  if (inside) {
    return (
      <View
        ref={anchorRef}
        collapsable={false}
        style={{ marginBottom: tokens.space.md, gap: tokens.space.xs }}
        testID={testID}
      >
        {field}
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

  return (
    <FieldShell
      label={label}
      labelMinLines={labelMinLines}
      error={error}
      helper={helper}
      labelHidden
      anchorRef={anchorRef}
      testID={testID}
    >
      {field}
    </FieldShell>
  );
}
