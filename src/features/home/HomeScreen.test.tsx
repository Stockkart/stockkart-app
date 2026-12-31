import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotReachable } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { HomeScreen } from './HomeScreen';

describe('HomeScreen', () => {
  it("draws today's numbers and opens a low-stock product", async () => {
    const client = fakeClient({
      dashboard: async () => ({
        keyMetrics: {
          totalProducts: 10,
          totalRevenueToday: 686,
          ordersToday: 4,
          lowStockItemsCount: 1,
          averageOrderValue: 171.5,
          totalCustomers: 3,
        },
        revenueBreakdown: {
          today: 686,
          yesterday: 600,
          thisWeek: 0,
          thisMonth: 0,
          percentageChangeToday: 14.3,
        },
        salesTrend: { last7Days: [{ date: '2026-12-31', revenue: 686, orderCount: 4 }] },
        lowStockItems: [
          { inventoryId: 'i1', name: 'Dettol Soap 75g', currentCount: 3, threshold: 10 },
        ],
      }),
    });
    renderScreen(<HomeScreen />, { client, bill: false });
    expect((await screen.findByTestId('home-sales-value')).textContent).toBe('₹\u00a0686.00');
    expect(screen.getByTestId('home-bills').textContent).toBe('4');
    expect(screen.getByTestId('home-change').textContent).toBe('↑ 14% from yesterday');
    fireEvent.click(screen.getByTestId('home-low-i1'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProductDetail', { id: 'i1' });
  });

  it('shows a skeleton while loading, and Try again when offline', async () => {
    const client = fakeClient({
      dashboard: async () => {
        throw new NotReachable('CONNECTION');
      },
    });
    renderScreen(<HomeScreen />, { client, bill: false });
    expect(screen.getByTestId('home-skeleton')).toBeTruthy();
    const notice = await screen.findByTestId('home-error');
    expect(notice.textContent).toContain("Can't reach StockKart");
    fireEvent.click(screen.getByTestId('home-error-action'));
    expect(client.dashboard).toHaveBeenCalledTimes(2);
  });
});
