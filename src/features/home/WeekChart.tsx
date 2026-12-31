/**
 * Home's last-7-days chart: one bar per day, and above them the chosen day in words ("Today ·
 * ₹ 1,504.00 · 9 bills"). Today is chosen at first; tapping a bar chooses that day, so every
 * amount can be read without squeezing seven numbers into the chart. The bars stand on one base
 * line; a day with nothing sold has no bar (its column is still a tap target), so a shop with one
 * day of sales shows one bar, not six hairlines.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from '../../components';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import { weekBarHeights, type WeekDay } from './dashboardView';

export interface WeekChartProps {
  days: readonly WeekDay[];
  /** TalkBack name of the chart: every day's amount in words. */
  accessibilityLabel: string;
  height?: number;
  testID?: string;
}

export function WeekChart({ days, accessibilityLabel, height = 96, testID }: WeekChartProps) {
  const { tokens } = useTheme();
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const chosen =
    days.find((d) => d.key === chosenKey) ?? days.find((d) => d.highlight) ?? days[days.length - 1];
  const heights = weekBarHeights(
    days.map((d) => d.value),
    height,
  );
  if (!chosen) return null;
  return (
    <View style={{ gap: tokens.space.sm }} testID={testID}>
      <AppText accessibilityLiveRegion="polite" testID={testID ? `${testID}-detail` : undefined}>
        {chosen.detail}
      </AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: tokens.space.sm,
            borderBottomWidth: 1,
            borderBottomColor: tokens.color.borderDefault,
          }}
        >
          {days.map((day, i) => {
            const selected = day.key === chosen.key;
            return (
              <Pressable
                key={day.key}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={day.detail}
                onPress={() => setChosenKey(day.key)}
                style={{ flex: 1, height, justifyContent: 'flex-end' }}
                testID={testID ? `${testID}-day-${i}` : undefined}
              >
                {heights[i] > 0 ? (
                  <View
                    style={{
                      height: heights[i],
                      borderTopLeftRadius: tokens.radius.sm,
                      borderTopRightRadius: tokens.radius.sm,
                      backgroundColor: selected ? tokens.color.brand : tokens.color.borderStrong,
                    }}
                    testID={testID ? `${testID}-bar-${i}` : undefined}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.xs }}>
          {days.map((day) => (
            <AppText
              key={day.key}
              variant="secondary"
              color={day.key === chosen.key ? 'textPrimary' : 'textSecondary'}
              align="center"
              style={{ flex: 1 }}
            >
              {day.label}
            </AppText>
          ))}
        </View>
      </View>
      <AppText variant="secondary" color="textMuted">
        {t('home.chartHint')}
      </AppText>
    </View>
  );
}
