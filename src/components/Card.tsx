/**
 * A plain card: `elevatedCard` (white with a soft shadow in light, a 1 px edge in dark) with the
 * standard inner padding. Screens group content in these.
 */
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import { elevatedCard } from './surfaces';

export interface CardProps {
  children?: ReactNode;
  /** No inner padding (a list of rows draws its own). */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({ children, flush = false, style, testID }: CardProps) {
  const { tokens, scheme } = useTheme();
  return (
    <View
      style={[
        elevatedCard(tokens, scheme),
        flush ? { overflow: 'hidden' } : { padding: tokens.space.md },
        style,
      ]}
      testID={testID}
    >
      {children}
    </View>
  );
}
