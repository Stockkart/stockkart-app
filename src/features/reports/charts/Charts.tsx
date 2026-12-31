/**
 * The report charts, sized for a phone (readable at 320 px, light and dark):
 *
 * - {@link TrendChart}: one figure over time as bars (a line when there are many points). Tap a
 *   point to read every figure of that point; chips switch the figure drawn.
 * - {@link DonutChart}: a ring with a legend that carries the numbers (the ring alone says
 *   nothing a screen reader or a small screen can use).
 * - {@link RankBars}: a ranked list, each name with its number and a bar against the largest.
 * - {@link SplitBar}: one bar cut into the server's parts, with the same legend.
 *
 * Every number shown is a server field formatted by the caller. A chart only places the values
 * against each other. Each chart is one element for TalkBack whose label says the numbers in
 * words; the legend, the rows and the readout are ordinary text.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { AppText, Card, ChoiceChips, Icon, type Choice } from '../../../components';
import { t } from '../../../i18n';
import { useTheme, type ColorToken } from '../../../theme';
import {
  arcPath,
  barFraction,
  barRects,
  extremes,
  labelIndexes,
  linePath,
  linePoints,
  num,
  ringArcs,
  valueRange,
  yOf,
} from './chartMath';

/** The series colours, in order; the second round is the same colours lighter. */
const SERIES: readonly ColorToken[] = ['brand', 'warning', 'success', 'danger', 'borderStrong'];

export function seriesColor(index: number): { token: ColorToken; opacity: number } {
  const round = Math.floor(index / SERIES.length);
  return {
    token: SERIES[index % SERIES.length],
    opacity: round === 0 ? 1 : round === 1 ? 0.5 : 0.25,
  };
}

/** A chart's card: its heading, an optional line under it, then the chart. */
export function ChartCard({
  title,
  note,
  children,
  testID,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Card testID={testID}>
      <View style={{ gap: tokens.space.sm + tokens.space.xs }}>
        <View style={{ gap: tokens.space.xs }}>
          <AppText variant="heading" accessibilityRole="header">
            {title}
          </AppText>
          {note ? (
            <AppText variant="secondary" color="textMuted">
              {note}
            </AppText>
          ) : null}
        </View>
        {children}
      </View>
    </Card>
  );
}

/** "Nothing to draw" inside a chart card. */
export function ChartEmpty({ text, testID }: { text?: string; testID?: string }) {
  return (
    <AppText color="textSecondary" testID={testID}>
      {text ?? t('chart.empty')}
    </AppText>
  );
}

export interface TrendSeries {
  key: string;
  label: string;
  format: (value: number) => string;
}

export interface TrendPoint {
  key: string;
  /** Under the chart ("1 Oct"). */
  short: string;
  /** In the readout ("1 Oct 2026"). */
  long: string;
  /** The server's figure for each series key. */
  values: Record<string, number>;
}

const PLOT_HEIGHT = 132;
const FALLBACK_WIDTH = 256;
/** More points than this are drawn as a line: bars would be hairlines on a phone. */
const MOST_BARS = 31;

/** The chart's text alternative: what it shows, its highest and lowest point, and the latest. */
export function trendAlt(
  title: string,
  points: readonly TrendPoint[],
  series: TrendSeries,
): string {
  if (points.length === 0) return t('chart.altEmpty', { title });
  const values = points.map((p) => num(p.values[series.key]));
  const ends = extremes(values);
  const last = points[points.length - 1];
  const high = ends ? points[ends.high] : last;
  const low = ends ? points[ends.low] : last;
  return t('chart.altTrend', {
    title,
    figure: series.label,
    count: points.length,
    high: series.format(num(high.values[series.key])),
    highAt: high.long,
    low: series.format(num(low.values[series.key])),
    lowAt: low.long,
    last: series.format(num(last.values[series.key])),
    lastAt: last.long,
  });
}

export function TrendChart({
  title,
  points,
  series,
  testID,
}: {
  /** For the text alternative. */
  title: string;
  points: readonly TrendPoint[];
  series: readonly TrendSeries[];
  testID: string;
}) {
  const { tokens } = useTheme();
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const [seriesKey, setSeriesKey] = useState(series[0]?.key ?? '');
  const [picked, setPicked] = useState<string | null>(null);
  const shown = series.find((s) => s.key === seriesKey) ?? series[0];
  if (!shown || points.length === 0) {
    return <ChartEmpty testID={`${testID}-empty`} />;
  }
  const values = points.map((p) => num(p.values[shown.key]));
  const range = valueRange(values);
  const at = Math.max(
    0,
    picked === null ? points.length - 1 : points.findIndex((p) => p.key === picked),
  );
  const point = points[at] ?? points[points.length - 1];
  const asLine = points.length > MOST_BARS;
  const bars = asLine ? [] : barRects(values, width, PLOT_HEIGHT);
  const dots = linePoints(values, width, PLOT_HEIGHT);
  const zero = yOf(0, range, PLOT_HEIGHT);
  const labels = labelIndexes(points.length, width < 240 ? 3 : 4);
  const choices: readonly Choice<string>[] = series.map((s) => ({ value: s.key, label: s.label }));
  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  return (
    <View style={{ gap: tokens.space.sm }} testID={testID}>
      {series.length > 1 ? (
        <ChoiceChips
          choices={choices}
          value={shown.key}
          onChange={setSeriesKey}
          label={t('chart.figure')}
          layout="scroll"
          testID={`${testID}-series`}
        />
      ) : null}
      <View
        style={{
          padding: tokens.space.sm + tokens.space.xs,
          borderRadius: tokens.radius.field,
          backgroundColor: tokens.color.bgSurface,
          gap: tokens.space.xs,
        }}
        accessibilityLiveRegion="polite"
        testID={`${testID}-readout`}
      >
        <AppText variant="secondary" color="textSecondary" testID={`${testID}-readout-when`}>
          {point.long}
        </AppText>
        {series.map((s) => (
          <View
            key={s.key}
            style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space.md }}
          >
            <AppText
              variant={s.key === shown.key ? 'body' : 'secondary'}
              color="textSecondary"
              style={{ flexShrink: 1 }}
            >
              {s.label}
            </AppText>
            <AppText
              variant={s.key === shown.key ? 'body' : 'secondary'}
              align="right"
              style={{ marginLeft: 'auto' }}
              testID={`${testID}-readout-${s.key}`}
            >
              {s.format(num(point.values[s.key]))}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="secondary" color="textMuted" testID={`${testID}-top`}>
        {t('chart.highest', { value: shown.format(range.max) })}
      </AppText>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={trendAlt(title, points, shown)}
        onLayout={onLayout}
        style={{ height: PLOT_HEIGHT, alignSelf: 'stretch' }}
        testID={`${testID}-plot`}
      >
        <Svg width={width} height={PLOT_HEIGHT}>
          <Line
            x1={0}
            x2={width}
            y1={zero}
            y2={zero}
            stroke={tokens.color.borderStrong}
            strokeWidth={1}
          />
          {asLine ? (
            <>
              <Line
                x1={dots[at].x}
                x2={dots[at].x}
                y1={0}
                y2={PLOT_HEIGHT}
                stroke={tokens.color.borderStrong}
                strokeWidth={1}
              />
              <Path
                d={linePath(dots)}
                stroke={tokens.color.brand}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
              />
              <Circle cx={dots[at].x} cy={dots[at].y} r={5} fill={tokens.color.brand} />
            </>
          ) : (
            bars.map((bar, i) => (
              <Rect
                key={points[i].key}
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                rx={Math.min(3, bar.width / 2)}
                fill={values[i] < 0 ? tokens.color.danger : tokens.color.brand}
                opacity={i === at ? 1 : 0.45}
              />
            ))
          )}
        </Svg>
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            flexDirection: 'row',
          }}
          importantForAccessibility="no-hide-descendants"
        >
          {points.map((p, i) => (
            <Pressable
              key={p.key}
              accessible={false}
              onPress={() => setPicked(p.key)}
              style={{ flex: 1 }}
              testID={`${testID}-point-${i}`}
            />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {labels.map((i) => (
          <AppText key={points[i].key} variant="secondary" color="textSecondary">
            {points[i].short}
          </AppText>
        ))}
      </View>
      <AppText variant="secondary" color="textMuted">
        {t('chart.tapToRead')}
      </AppText>
    </View>
  );
}

export interface Slice {
  key: string;
  label: string;
  /** The server's figure, for the drawing only. */
  value: number;
  /** The same figure as the user reads it. */
  text: string;
}

function Swatch({ index }: { index: number }) {
  const { tokens } = useTheme();
  const { token, opacity } = seriesColor(index);
  return (
    <View
      style={{
        width: 12,
        height: 12,
        marginTop: 6,
        borderRadius: tokens.radius.sm,
        backgroundColor: tokens.color[token],
        opacity,
      }}
    />
  );
}

/** The legend: a colour, the name (it may wrap) and the server's number. */
export function Legend({ slices, testID }: { slices: readonly Slice[]; testID: string }) {
  const { tokens } = useTheme();
  return (
    <View style={{ gap: tokens.space.sm }} testID={testID}>
      {slices.map((slice, i) => (
        <View
          key={slice.key}
          style={{ flexDirection: 'row', gap: tokens.space.sm, alignItems: 'flex-start' }}
          testID={`${testID}-${slice.key}`}
        >
          <Swatch index={i} />
          <AppText style={{ flex: 1 }}>{slice.label}</AppText>
          <AppText align="right" testID={`${testID}-${slice.key}-value`}>
            {slice.text}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** "Sales by product: Rice ₹ 400.00, Dal ₹ 120.00." */
export function slicesAlt(title: string, slices: readonly Slice[]): string {
  if (slices.length === 0) return t('chart.altEmpty', { title });
  return t('chart.altList', {
    title,
    list: slices.map((s) => `${s.label} ${s.text}`).join(', '),
  });
}

const RING = 132;
const RING_WIDTH = 22;

export function DonutChart({
  title,
  slices,
  centre,
  testID,
}: {
  /** For the text alternative. */
  title: string;
  slices: readonly Slice[];
  /** A server total for the middle of the ring. */
  centre?: { value: string; label: string };
  testID: string;
}) {
  const { tokens } = useTheme();
  const arcs = ringArcs(slices.map((s) => s.value));
  const drawn = arcs.some((a) => a.end > a.start);
  if (slices.length === 0) return <ChartEmpty testID={`${testID}-empty`} />;
  const r = (RING - RING_WIDTH) / 2;
  return (
    <View style={{ gap: tokens.space.md }} testID={testID}>
      {drawn ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={slicesAlt(title, slices)}
          style={{ alignSelf: 'center', width: RING, height: RING, justifyContent: 'center' }}
          testID={`${testID}-ring`}
        >
          <Svg width={RING} height={RING} style={{ position: 'absolute' }}>
            {arcs.map((arc, i) => {
              const d = arcPath(RING / 2, RING / 2, r, arc);
              if (!d) return null;
              const { token, opacity } = seriesColor(i);
              return (
                <Path
                  key={slices[i].key}
                  d={d}
                  stroke={tokens.color[token]}
                  opacity={opacity}
                  strokeWidth={RING_WIDTH}
                  fill="none"
                />
              );
            })}
          </Svg>
          {centre ? (
            <View style={{ alignItems: 'center', paddingHorizontal: RING_WIDTH + 4 }}>
              <AppText variant="secondary" align="center" testID={`${testID}-centre`}>
                {centre.value}
              </AppText>
              <AppText variant="secondary" color="textMuted" align="center">
                {centre.label}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
      <Legend slices={slices} testID={`${testID}-legend`} />
    </View>
  );
}

/** One bar cut into the server's parts (cash / online / credit), with the legend. */
export function SplitBar({
  title,
  slices,
  testID,
}: {
  title: string;
  slices: readonly Slice[];
  testID: string;
}) {
  const { tokens } = useTheme();
  if (slices.length === 0) return <ChartEmpty testID={`${testID}-empty`} />;
  const parts = slices
    .map((s, i) => ({ slice: s, index: i }))
    .filter((p) => num(p.slice.value) > 0);
  return (
    <View style={{ gap: tokens.space.md }} testID={testID}>
      {parts.length > 0 ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={slicesAlt(title, slices)}
          style={{
            flexDirection: 'row',
            height: 20,
            borderRadius: tokens.radius.md,
            overflow: 'hidden',
            gap: 2,
          }}
          testID={`${testID}-bar`}
        >
          {parts.map(({ slice, index }) => {
            const { token, opacity } = seriesColor(index);
            return (
              <View
                key={slice.key}
                style={{
                  flexGrow: slice.value,
                  flexBasis: 0,
                  minWidth: 4,
                  backgroundColor: tokens.color[token],
                  opacity,
                }}
              />
            );
          })}
        </View>
      ) : null}
      <Legend slices={slices} testID={`${testID}-legend`} />
    </View>
  );
}

export interface RankRow {
  key: string;
  label: string;
  /** A line under the name. */
  line?: string;
  value: number;
  text: string;
  onPress?: () => void;
}

/** A ranked list: the name and its number, with a bar against the largest in the list. */
export function RankBars({ rows, testID }: { rows: readonly RankRow[]; testID: string }) {
  const { tokens } = useTheme();
  if (rows.length === 0) return <ChartEmpty testID={`${testID}-empty`} />;
  const values = rows.map((r) => r.value);
  return (
    <View style={{ gap: tokens.space.md }} testID={testID}>
      {rows.map((row, i) => {
        const body = (
          <View style={{ gap: tokens.space.xs }}>
            <View style={{ flexDirection: 'row', gap: tokens.space.sm, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <AppText>{row.label}</AppText>
                {row.line ? (
                  <AppText variant="secondary" color="textSecondary">
                    {row.line}
                  </AppText>
                ) : null}
              </View>
              <AppText align="right" testID={`${testID}-${i}-value`}>
                {row.text}
              </AppText>
              {row.onPress ? <Icon name="chevron" size={20} color="textSecondary" /> : null}
            </View>
            <View
              style={{
                height: 8,
                borderRadius: tokens.radius.pill,
                backgroundColor: tokens.color.bgSurface,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${Math.round(barFraction(row.value, values) * 100)}%`,
                  minWidth: num(row.value) === 0 ? 0 : 4,
                  height: 8,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: row.value < 0 ? tokens.color.danger : tokens.color.brand,
                }}
                testID={`${testID}-${i}-bar`}
              />
            </View>
          </View>
        );
        return row.onPress ? (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            accessibilityLabel={t('chart.openRow', { name: row.label, value: row.text })}
            onPress={row.onPress}
            style={{ minHeight: 48, justifyContent: 'center' }}
            testID={`${testID}-${i}`}
          >
            {body}
          </Pressable>
        ) : (
          <View
            key={row.key}
            accessible
            accessibilityLabel={`${row.label}, ${row.text}`}
            testID={`${testID}-${i}`}
          >
            {body}
          </View>
        );
      })}
    </View>
  );
}
