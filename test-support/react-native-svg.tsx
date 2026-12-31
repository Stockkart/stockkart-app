/**
 * Test stand-in for `react-native-svg` (a native module): each shape the report charts draw is the
 * DOM's own SVG element with the same attributes, so a chart test can count bars, read a path or
 * a fill. `vite.config.mts` aliases the package to this file in the test run only.
 */
import type { ReactNode } from 'react';

type ShapeProps = Record<string, unknown> & { children?: ReactNode; testID?: string };

function shape(tag: 'svg' | 'path' | 'circle' | 'rect' | 'line' | 'g') {
  return function Shape({ children, testID, style: _style, ...rest }: ShapeProps) {
    const Tag = tag;
    const attributes: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(rest)) {
      if (typeof value === 'string' || typeof value === 'number') attributes[key] = value;
    }
    return (
      <Tag data-testid={testID} {...attributes}>
        {children}
      </Tag>
    );
  };
}

const Svg = shape('svg');
export default Svg;
export { Svg };
export const Path = shape('path');
export const Circle = shape('circle');
export const Rect = shape('rect');
export const Line = shape('line');
export const G = shape('g');
