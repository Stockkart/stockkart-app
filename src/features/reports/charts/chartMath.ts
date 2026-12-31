/**
 * The geometry of the report charts: where a server figure sits in a drawing of a given size.
 * Nothing here adds figures up into a number a user reads; a chart only places the server's
 * values against each other (a bar's height against the tallest, a ring's arc against the ring).
 *
 * Pure: no Expo or React Native import.
 */

/** A finite number, or 0 for anything else the server may send (null, a missing field). */
export function num(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export interface ValueRange {
  /** 0 or the lowest value below 0. */
  min: number;
  /** The highest value, at least 0. */
  max: number;
}

/** The range a chart's height covers: always includes 0, so a bar starts at the base line. */
export function valueRange(values: readonly number[]): ValueRange {
  let min = 0;
  let max = 0;
  for (const v of values) {
    const n = num(v);
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return { min, max };
}

/** The y of `value` in a drawing `height` tall (0 at the top). A flat range sits on the base. */
export function yOf(value: number, range: ValueRange, height: number): number {
  const span = range.max - range.min;
  if (span <= 0) return height;
  return height - ((num(value) - range.min) / span) * height;
}

export interface Point {
  x: number;
  y: number;
}

/** One point per value, each in the middle of its column, across `width`. */
export function linePoints(values: readonly number[], width: number, height: number): Point[] {
  const range = valueRange(values);
  const step = values.length > 0 ? width / values.length : 0;
  return values.map((v, i) => ({ x: step * (i + 0.5), y: yOf(v, range, height) }));
}

const fixed = (n: number) => String(Math.round(n * 100) / 100);

/** An SVG path through the points (`M x y L x y …`); empty for no points. */
export function linePath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fixed(p.x)} ${fixed(p.y)}`).join(' ');
}

export interface BarRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The thinnest a bar of a value other than 0 is drawn, so a small day is still visible. */
export const MIN_BAR = 2;

/**
 * One bar per value, in columns across `width` with a gap that shrinks as the columns do. A bar
 * grows up from the zero line for a value above 0 and down from it for one below.
 */
export function barRects(values: readonly number[], width: number, height: number): BarRect[] {
  const range = valueRange(values);
  const step = values.length > 0 ? width / values.length : 0;
  const gap = Math.min(6, step * 0.25);
  const zero = yOf(0, range, height);
  return values.map((v, i) => {
    const y = yOf(v, range, height);
    const top = Math.min(y, zero);
    const tall = Math.abs(zero - y);
    const drawn = num(v) === 0 ? 0 : Math.max(MIN_BAR, tall);
    return {
      x: step * i + gap / 2,
      y: num(v) > 0 ? Math.min(top, zero - drawn) : top,
      width: Math.max(1, step - gap),
      height: drawn,
    };
  });
}

/**
 * Which points get a label under the chart: the first, the last and evenly spaced ones between,
 * at most `most`. Every point when they all fit.
 */
export function labelIndexes(count: number, most = 4): number[] {
  if (count <= 0) return [];
  if (count <= most) return Array.from({ length: count }, (_, i) => i);
  const picked = new Set<number>();
  for (let i = 0; i < most; i += 1) {
    picked.add(Math.round((i * (count - 1)) / (most - 1)));
  }
  return [...picked].sort((a, b) => a - b);
}

/** How much of a ranked bar's track a value fills (0 to 1), against the largest size in the list. */
export function barFraction(value: number, values: readonly number[]): number {
  const largest = Math.max(0, ...values.map((v) => Math.abs(num(v))));
  if (largest === 0) return 0;
  return Math.min(1, Math.abs(num(value)) / largest);
}

export interface Arc {
  /** Radians from the top, clockwise. */
  start: number;
  end: number;
}

const FULL = Math.PI * 2;

/**
 * The arc each value takes on a ring, in order. A value of 0 or less takes none (`start === end`).
 * This is drawing only: the legend beside the ring carries the server's own numbers.
 */
export function ringArcs(values: readonly number[]): Arc[] {
  const sizes = values.map((v) => Math.max(0, num(v)));
  const whole = sizes.reduce((a, b) => a + b, 0);
  let at = 0;
  return sizes.map((size) => {
    const start = at;
    at += whole > 0 ? (size / whole) * FULL : 0;
    return { start, end: at };
  });
}

/** The SVG path of an arc of radius `r` around (`cx`, `cy`); empty for an arc of no length. */
export function arcPath(cx: number, cy: number, r: number, arc: Arc): string {
  const sweep = arc.end - arc.start;
  if (sweep <= 0) return '';
  // A full ring cannot be one arc command (start and end meet): stop a hair short.
  const end = sweep >= FULL ? arc.end - 0.0001 : arc.end;
  const at = (angle: number) => ({
    x: cx + r * Math.sin(angle),
    y: cy - r * Math.cos(angle),
  });
  const a = at(arc.start);
  const b = at(end);
  const large = end - arc.start > Math.PI ? 1 : 0;
  return `M${fixed(a.x)} ${fixed(a.y)} A${fixed(r)} ${fixed(r)} 0 ${large} 1 ${fixed(b.x)} ${fixed(
    b.y,
  )}`;
}

/** The index of the largest and of the smallest value (the first of each); null for no values. */
export function extremes(values: readonly number[]): { high: number; low: number } | null {
  if (values.length === 0) return null;
  let high = 0;
  let low = 0;
  values.forEach((v, i) => {
    if (num(v) > num(values[high])) high = i;
    if (num(v) < num(values[low])) low = i;
  });
  return { high, low };
}

/**
 * Whether a section whose top is at `y` is close enough to what the user has scrolled to
 * (`reached` = the lowest point the viewport has shown) to load now. Unknown positions wait.
 */
export function isNear(y: number | null, reached: number | null, margin = 240): boolean {
  return y !== null && reached !== null && y <= reached + margin;
}
