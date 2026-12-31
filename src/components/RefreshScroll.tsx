/**
 * The scrolling body of a pushed list screen with pull to refresh: put it inside a `Screen`
 * (without `scroll`) so the top bar and footer stay fixed. Padding and gaps match `Screen scroll`.
 */
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { useTheme } from '../theme';
import { SCREEN_PADDING } from './layout';

export interface RefreshScrollProps {
  refreshing: boolean;
  onRefresh: () => void;
  children?: ReactNode;
  testID?: string;
}

export function RefreshScroll({ refreshing, onRefresh, children, testID }: RefreshScrollProps) {
  const { tokens } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingBottom: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[tokens.color.brand]}
          progressBackgroundColor={tokens.color.bgElevated}
        />
      }
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}
