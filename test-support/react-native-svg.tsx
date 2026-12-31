/**
 * Test stand-in for `react-native-svg` (a native module): plain DOM `<svg>` parts, so a rendered
 * test can read what a component drew.
 */
import type { ReactNode } from 'react';

interface SvgProps {
  width?: number | string;
  height?: number | string;
  viewBox?: string;
  children?: ReactNode;
}

export default function Svg({ width, height, viewBox, children }: SvgProps) {
  return (
    <svg width={width} height={height} viewBox={viewBox}>
      {children}
    </svg>
  );
}
export { Svg };

export function Path({ d, fill }: { d?: string; fill?: string }) {
  return <path d={d} fill={fill} />;
}

export function Rect(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
}) {
  return <rect {...props} />;
}
