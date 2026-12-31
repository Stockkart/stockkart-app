/**
 * The pinned bar of a bill-like screen (Add stock, Sell): one line of text with the amount at the
 * right, an optional message under it, then the screen's main button(s). It goes in `Screen`'s
 * `footer`, which gives it the hairline above and the safe-area padding.
 *
 *   <Screen footer={
 *     <SummaryBar text="3 products · 84 pcs" amount={rupees(total)}>
 *       <PrimaryButton label="Save stock" onPress={save} />
 *     </SummaryBar>
 *   }>
 *
 * The amount never wraps away from its text line unless there is no room: then it drops under the
 * text, still right-aligned. `message` says what is still missing ("Choose the vendor") in
 * `danger`, or a note in `textSecondary`; it is a live region.
 */
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useTheme } from '../theme';
import { talkbackLabel } from './a11y';
import { AppText } from './AppText';

export interface SummaryBarProps {
  /** The left text: what the amount is for ("3 products · 84 pcs", "Total"). */
  text: string;
  /** The amount at the right, already formatted (`rupees(total)`). */
  amount?: string;
  /** A spinner replaces the amount while the server recalculates. */
  loading?: boolean;
  /** One line under the text: what is missing, or a note. */
  message?: string;
  messageTone?: 'danger' | 'secondary';
  /** The button(s) under the line. */
  children?: ReactNode;
  testID?: string;
}

export function SummaryBar({
  text,
  amount,
  loading = false,
  message,
  messageTone = 'danger',
  children,
  testID,
}: SummaryBarProps) {
  const { tokens } = useTheme();
  return (
    <View style={{ gap: tokens.space.sm }} testID={testID}>
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={talkbackLabel(text, amount, message)}
        style={{ gap: tokens.space.xs }}
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            columnGap: tokens.space.md,
          }}
        >
          <AppText
            color="textSecondary"
            style={{ flexShrink: 1 }}
            testID={testID ? `${testID}-text` : undefined}
          >
            {text}
          </AppText>
          {loading ? (
            <ActivityIndicator color={tokens.color.brand} />
          ) : amount ? (
            <AppText
              variant="heading"
              align="right"
              style={{ marginLeft: 'auto' }}
              testID={testID ? `${testID}-amount` : undefined}
            >
              {amount}
            </AppText>
          ) : null}
        </View>
        {message ? (
          <AppText
            variant="secondary"
            color={messageTone === 'danger' ? 'danger' : 'textSecondary'}
            accessibilityLiveRegion="polite"
            testID={testID ? `${testID}-message` : undefined}
          >
            {message}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}
