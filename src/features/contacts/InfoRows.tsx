/**
 * Label / value rows in one card (the product detail's layout). A row whose value is missing or
 * blank is left out; with no row at all nothing is drawn.
 */
import { View } from 'react-native';

import { AppText, Card } from '../../components';
import { useTheme } from '../../theme';

export interface InfoRow {
  label: string;
  value: string | null | undefined;
}

export function InfoRows({ rows, testID }: { rows: readonly InfoRow[]; testID?: string }) {
  const { tokens } = useTheme();
  const shown = rows.filter((r) => (r.value ?? '').trim() !== '');
  if (shown.length === 0) return null;
  return (
    <Card flush testID={testID}>
      {shown.map((row, i) => (
        <View
          key={row.label}
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: tokens.space.md,
            padding: tokens.space.md,
            borderBottomWidth: i === shown.length - 1 ? 0 : 1,
            borderBottomColor: tokens.color.borderDefault,
          }}
        >
          <AppText color="textSecondary">{row.label}</AppText>
          <AppText style={{ flexShrink: 1 }} align="right">
            {row.value}
          </AppText>
        </View>
      ))}
    </Card>
  );
}
