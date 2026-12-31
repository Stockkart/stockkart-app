/**
 * A QR code for a text (a pairing code, a table's ordering link), drawn with `react-native-svg`.
 * It is always dark squares on a white card with a quiet edge, in the light theme's colours, also
 * in dark mode: phone cameras read a dark-on-light code most reliably.
 *
 * The code is one image for TalkBack; the caller writes `accessibilityLabel` and shows the same
 * value as text next to it for people who cannot scan.
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { light, useTheme } from '../theme';
import { qrMatrix, qrPath, type QrLevel } from './qrMatrix';

export interface QrCodeProps {
  value: string;
  /** Width and height in dp, quiet edge included. Default 220. */
  size?: number;
  /** Error correction: `M` by default; `Q` or `H` when the code will be printed small. */
  level?: QrLevel;
  accessibilityLabel: string;
  testID?: string;
}

/** Quiet edge in squares (the QR standard asks for 4). */
export const QR_QUIET = 4;

export function QrCode({
  value,
  size = 220,
  level = 'M',
  accessibilityLabel,
  testID,
}: QrCodeProps) {
  const { tokens } = useTheme();
  const { path, squares } = useMemo(() => {
    const matrix = qrMatrix(value, level);
    return { path: qrPath(matrix, QR_QUIET), squares: matrix.length + QR_QUIET * 2 };
  }, [value, level]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: size,
        height: size,
        borderRadius: tokens.radius.sm,
        overflow: 'hidden',
        alignSelf: 'center',
      }}
      testID={testID}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${squares} ${squares}`}>
        <Rect x={0} y={0} width={squares} height={squares} fill={light.color.bgElevated} />
        <Path d={path} fill={light.color.textPrimary} />
      </Svg>
    </View>
  );
}
