/**
 * An empty list, inbox or wait: an optional icon in a tinted circle, an optional short title, one
 * sentence in `secondary`, centred, and, when the screen has something the user can do about it,
 * one button to start the job (secondary by default; `primary` when it is the screen's main
 * action and nothing is pinned at the bottom). An optional `illustration` sits
 * above the sentence and is clipped to a third of the window height, whatever it draws, so no
 * picture can push the sentence or the button off a small phone; none is drawn in this version.
 */
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { useTheme } from '../theme';
import { talkbackLabel } from './a11y';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';

export interface EmptyStateProps {
  sentence: string;
  /** A short heading above the sentence ("No products yet"). */
  title?: string;
  /** A glyph in a tinted circle above the text. */
  icon?: IconName;
  /** A button that starts the job ("Add product"). */
  action?: {
    label: string;
    onPress: () => void;
    icon?: IconName;
    /** A filled button instead of the outlined one. */
    primary?: boolean;
    testID?: string;
  };
  /** A decorative picture above the sentence; never taller than a third of the window. */
  illustration?: ReactNode;
  testID?: string;
}

/** The tallest an empty-state illustration may be on a window `windowHeight` dp tall. */
export function illustrationMaxHeight(windowHeight: number): number {
  return Math.floor(windowHeight / 3);
}

/** The icon circle and its glyph. */
const EMPTY_CIRCLE = 64;
const EMPTY_ICON = 28;

export function EmptyState({
  sentence,
  title,
  icon,
  action,
  illustration,
  testID,
}: EmptyStateProps) {
  const { tokens } = useTheme();
  const { height } = useWindowDimensions();
  return (
    <View
      style={{ alignItems: 'center', paddingVertical: tokens.space.xl }}
      accessibilityRole="summary"
      accessibilityLabel={talkbackLabel(title, sentence)}
      testID={testID}
    >
      {illustration ? (
        <View
          style={{
            maxHeight: illustrationMaxHeight(height),
            overflow: 'hidden',
            alignItems: 'center',
            marginBottom: tokens.space.lg,
          }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID={testID ? `${testID}-illustration` : undefined}
        >
          {illustration}
        </View>
      ) : null}
      {icon ? (
        <View
          style={{
            width: EMPTY_CIRCLE,
            height: EMPTY_CIRCLE,
            borderRadius: EMPTY_CIRCLE / 2,
            backgroundColor: tokens.color.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: tokens.space.md,
          }}
          testID={testID ? `${testID}-icon` : undefined}
        >
          <Icon name={icon} size={EMPTY_ICON} color="brand" />
        </View>
      ) : null}
      {title ? (
        <AppText
          variant="heading"
          align="center"
          style={{ marginBottom: tokens.space.xs }}
          testID={testID ? `${testID}-title` : undefined}
        >
          {title}
        </AppText>
      ) : null}
      <AppText
        variant="secondary"
        color="textSecondary"
        align="center"
        accessibilityLiveRegion="polite"
      >
        {sentence}
      </AppText>
      {action ? (
        <View style={{ marginTop: tokens.space.lg, width: '100%' }}>
          {action.primary ? (
            <PrimaryButton
              label={action.label}
              icon={action.icon}
              onPress={action.onPress}
              testID={action.testID ?? (testID ? `${testID}-action` : undefined)}
            />
          ) : (
            <SecondaryButton
              label={action.label}
              icon={action.icon}
              onPress={action.onPress}
              testID={action.testID ?? (testID ? `${testID}-action` : undefined)}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}
