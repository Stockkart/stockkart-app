/**
 * Seven small bars (the Home tab's last-7-days sales), drawn with plain views. The tallest bar is
 * the full height; a day with nothing sold shows a thin stub so the day is still visible. The
 * chart is one TalkBack element whose label the caller writes (the numbers in words).
 */
import { View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';

export interface Bar {
  key: string;
  /** Under the bar ("Mon"). */
  label: string;
  value: number;
  /** Drawn in `brand` (today); the other days in `borderStrong`. */
  highlight?: boolean;
}

export interface BarChartProps {
  bars: readonly Bar[];
  accessibilityLabel: string;
  height?: number;
  testID?: string;
}

const STUB = 3;

/** The bar heights for `values` in a chart `height` dp tall. */
export function barHeights(values: readonly number[], height: number): number[] {
  const max = Math.max(0, ...values.map((v) => (Number.isFinite(v) ? v : 0)));
  return values.map((v) => {
    const value = Number.isFinite(v) && v > 0 ? v : 0;
    if (max === 0 || value === 0) return STUB;
    return Math.max(STUB, Math.round((value / max) * height));
  });
}

export function BarChart({ bars, accessibilityLabel, height = 96, testID }: BarChartProps) {
  const { tokens } = useTheme();
  const heights = barHeights(
    bars.map((b) => b.value),
    height,
  );
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: tokens.space.sm }}
      testID={testID}
    >
      {bars.map((bar, i) => (
        <View key={bar.key} style={{ flex: 1, alignItems: 'center', gap: tokens.space.xs }}>
          <View
            style={{
              width: '100%',
              height: heights[i],
              borderRadius: tokens.radius.sm,
              backgroundColor: bar.highlight ? tokens.color.brand : tokens.color.borderStrong,
            }}
            testID={testID ? `${testID}-bar-${i}` : undefined}
          />
          <AppText variant="secondary" color="textSecondary">
            {bar.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}
