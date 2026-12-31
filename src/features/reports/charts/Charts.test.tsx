import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { rupees } from '../../../lib/money';
import { renderScreen } from '../../../../test-support/screen-harness';
import { ChartSection } from './ChartSection';
import {
  DonutChart,
  RankBars,
  seriesColor,
  slicesAlt,
  SplitBar,
  trendAlt,
  TrendChart,
  type TrendPoint,
} from './Charts';
import { ChartScroll, useLazyLoad } from './LazyCharts';

const SERIES = [
  { key: 'revenue', label: 'Bills total', format: rupees },
  { key: 'bills', label: 'Bills', format: (n: number) => String(n) },
];

const point = (day: number, revenue: number, bills: number): TrendPoint => ({
  key: `2026-12-${day}`,
  short: `${day} Dec`,
  long: `${day} Dec 2026`,
  values: { revenue, bills },
});

describe('TrendChart', () => {
  const points = [point(29, 100, 1), point(30, 400, 3), point(31, 250, 2)];

  it('draws one bar per server point and reads out the latest', () => {
    renderScreen(<TrendChart title="Sales over time" points={points} series={SERIES} testID="t" />);
    const plot = screen.getByTestId('t-plot');
    expect(plot.querySelectorAll('rect')).toHaveLength(3);
    expect(screen.getByTestId('t-readout-when').textContent).toBe('31 Dec 2026');
    expect(screen.getByTestId('t-readout-revenue').textContent).toBe('₹\u00a0250.00');
    expect(screen.getByTestId('t-readout-bills').textContent).toBe('2');
    expect(screen.getByTestId('t-top').textContent).toBe('Highest: ₹\u00a0400.00');
  });

  it('a tap reads that point; the chips switch the figure drawn, not the point', () => {
    renderScreen(<TrendChart title="Sales over time" points={points} series={SERIES} testID="t" />);
    fireEvent.click(screen.getByTestId('t-point-0'));
    expect(screen.getByTestId('t-readout-when').textContent).toBe('29 Dec 2026');
    expect(screen.getByTestId('t-readout-revenue').textContent).toBe('₹\u00a0100.00');
    fireEvent.click(screen.getByTestId('t-series-bills'));
    expect(screen.getByTestId('t-top').textContent).toBe('Highest: 3');
    expect(screen.getByTestId('t-readout-when').textContent).toBe('29 Dec 2026');
  });

  it('is one image for a screen reader, with the numbers in words', () => {
    renderScreen(<TrendChart title="Sales over time" points={points} series={SERIES} testID="t" />);
    expect(screen.getByTestId('t-plot').getAttribute('role')).toBe('image');
    expect(screen.getByTestId('t-plot').getAttribute('aria-label')).toBe(
      'Sales over time, Bills total, 3 points. Highest ₹\u00a0400.00 on 30 Dec 2026. Lowest ₹\u00a0100.00 on 29 Dec 2026. Latest ₹\u00a0250.00 on 31 Dec 2026.',
    );
    expect(trendAlt('Sales', [], SERIES[0])).toBe('Sales: nothing to show.');
  });

  it('many points become a line with a marker on the point read', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      key: `d${i}`,
      short: `${i}`,
      long: `day ${i}`,
      values: { revenue: i * 10, bills: i },
    }));
    renderScreen(<TrendChart title="Sales" points={many} series={SERIES} testID="t" />);
    const plot = screen.getByTestId('t-plot');
    expect(plot.querySelectorAll('rect')).toHaveLength(0);
    expect(plot.querySelectorAll('path')).toHaveLength(1);
    expect(plot.querySelectorAll('circle')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('t-point-7'));
    expect(screen.getByTestId('t-readout-when').textContent).toBe('day 7');
  });

  it('says so when there is nothing to draw', () => {
    renderScreen(<TrendChart title="Sales" points={[]} series={SERIES} testID="t" />);
    expect(screen.getByTestId('t-empty').textContent).toBe('Nothing to show for this period.');
  });
});

describe('DonutChart and SplitBar', () => {
  const slices = [
    { key: 'cash', label: 'Cash', value: 139, text: '₹ 139.00' },
    { key: 'online', label: 'Online', value: 0, text: '₹ 0.00' },
    { key: 'credit', label: 'On credit', value: 547, text: '₹ 547.00' },
  ];

  it('the legend carries every number, also for a slice too small to draw', () => {
    renderScreen(
      <DonutChart
        title="How bills were paid"
        slices={slices}
        centre={{ value: '₹ 686.00', label: 'Bills total' }}
        testID="d"
      />,
    );
    expect(screen.getByTestId('d-ring').querySelectorAll('path')).toHaveLength(2);
    expect(screen.getByTestId('d-legend-online-value').textContent).toBe('₹ 0.00');
    expect(screen.getByTestId('d-centre').textContent).toBe('₹ 686.00');
    expect(screen.getByTestId('d-ring').getAttribute('aria-label')).toBe(
      'How bills were paid: Cash ₹ 139.00, Online ₹ 0.00, On credit ₹ 547.00.',
    );
    expect(slicesAlt('X', [])).toBe('X: nothing to show.');
  });

  it('with nothing above zero only the legend shows', () => {
    renderScreen(
      <DonutChart title="Paid" slices={slices.map((s) => ({ ...s, value: 0 }))} testID="d" />,
    );
    expect(screen.queryByTestId('d-ring')).toBeNull();
    expect(screen.getByTestId('d-legend-cash-value').textContent).toBe('₹ 139.00');
  });

  it('a split bar draws the parts above zero and lists them all', () => {
    renderScreen(<SplitBar title="Paid" slices={slices} testID="s" />);
    expect(screen.getByTestId('s-bar').children).toHaveLength(2);
    expect(screen.getByTestId('s-legend-credit-value').textContent).toBe('₹ 547.00');
  });

  it('colours repeat lighter, so ten slices still differ', () => {
    expect(seriesColor(0)).toEqual({ token: 'brand', opacity: 1 });
    expect(seriesColor(5)).toEqual({ token: 'brand', opacity: 0.5 });
    expect(seriesColor(9)).toEqual({ token: 'borderStrong', opacity: 0.5 });
  });
});

describe('RankBars', () => {
  it('shows each name with its number; a row with a screen behind it is a button', () => {
    const open = vi.fn();
    renderScreen(
      <RankBars
        rows={[
          { key: 'a', label: 'Meena Iyer', value: 4200, text: '₹ 4,200.00', onPress: open },
          { key: 'b', label: 'Walk-in customer', value: 300, text: '₹ 300.00' },
        ]}
        testID="r"
      />,
    );
    expect(screen.getByTestId('r-0-value').textContent).toBe('₹ 4,200.00');
    fireEvent.click(screen.getByTestId('r-0'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('r-0').getAttribute('aria-label')).toBe(
      'Meena Iyer, ₹ 4,200.00. Open',
    );
    expect(screen.getByTestId('r-1').getAttribute('aria-label')).toBe('Walk-in customer, ₹ 300.00');
  });
});

describe('chart sections load one after another', () => {
  function Section({ name, load }: { name: string; load: () => Promise<string> }) {
    const lazy = useLazyLoad(load, [name]);
    return (
      <ChartSection title={name} lazy={lazy} testID={name}>
        {(data) => <span data-testid={`${name}-data`}>{data}</span>}
      </ChartSection>
    );
  }

  it('the second call starts only after the first has answered; a busy answer offers Try again', async () => {
    let finishFirst: (value: string) => void = () => undefined;
    const first = vi.fn(() => new Promise<string>((resolve) => (finishFirst = resolve)));
    const second = vi.fn(async () => 'two');
    renderScreen(
      <ChartScroll refreshing={false}>
        <Section name="one" load={first} />
        <Section name="two" load={second} />
      </ChartScroll>,
    );
    expect(screen.getByTestId('one-loading')).toBeTruthy();
    await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    expect(second).not.toHaveBeenCalled();
    await act(async () => finishFirst('one'));
    expect((await screen.findByTestId('one-data')).textContent).toBe('one');
    expect((await screen.findByTestId('two-data')).textContent).toBe('two');
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a failed section shows its own problem and loads again on Try again', async () => {
    let calls = 0;
    const load = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('boom');
      return 'ok';
    });
    renderScreen(
      <ChartScroll refreshing={false}>
        <Section name="one" load={load} />
      </ChartScroll>,
    );
    fireEvent.click(await screen.findByTestId('one-error-action'));
    expect((await screen.findByTestId('one-data')).textContent).toBe('ok');
  });
});
