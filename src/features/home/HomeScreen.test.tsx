import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotReachable } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { memoryDraftStorage } from '../stock/draftStore';
import { HomeScreen } from './HomeScreen';
import { writeShortcuts } from './shortcutStore';

const DASHBOARD = {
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
  salesTrend: {
    last7Days: [
      { date: '2026-12-29', revenue: 0, orderCount: 0 },
      { date: '2026-12-30', revenue: 1372, orderCount: 6 },
      { date: '2026-12-31', revenue: 686, orderCount: 4 },
    ],
  },
  lowStockItems: [{ inventoryId: 'i1', name: 'Dettol Soap 75g', currentCount: 3, threshold: 10 }],
};

const shortcutIds = () =>
  Array.from(
    screen.getByTestId('home-shortcuts').querySelectorAll('[data-testid^="home-shortcut-"]'),
  ).map((n) => n.getAttribute('data-testid')?.replace('home-shortcut-', ''));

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

  it('has the usual shortcuts one tap from Home, and Edit', async () => {
    const client = fakeClient({ dashboard: async () => DASHBOARD });
    renderScreen(<HomeScreen />, { client });
    await waitFor(() =>
      expect(shortcutIds()).toEqual([
        'addStock',
        'history',
        'customers',
        'vendors',
        'staff',
        'analytics',
        'returnCustomer',
        'all',
      ]),
    );
    expect(screen.getByTestId('home-shortcut-analytics').textContent).toBe('Analytics');
    expect(screen.getByTestId('home-shortcut-returnCustomer').textContent).toBe('Returns');
    fireEvent.click(screen.getByTestId('home-shortcut-addStock'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.click(screen.getByTestId('home-shortcut-staff'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffHome');
    fireEvent.click(screen.getByTestId('home-shortcut-all'));
    expect(navigation.navigate).toHaveBeenCalledWith('Main', { screen: 'More' });
    fireEvent.click(screen.getByTestId('home-shortcuts-edit'));
    expect(navigation.navigate).toHaveBeenCalledWith('EditShortcuts');
  });

  it('leaves out a shortcut the user cannot open', async () => {
    const client = fakeClient({
      dashboard: async () => DASHBOARD,
      shopAccess: async () => ({
        role: 'CASHIER',
        owner: false,
        modules: { analytics: false, mis: false, accounting: false, taxes: false },
      }),
    });
    renderScreen(<HomeScreen />, { client });
    await screen.findByTestId('home-shortcut-addStock');
    await screen.findByTestId('home-sales-value');
    expect(shortcutIds()).not.toContain('analytics');
  });

  it('shows the shortcuts the user chose, in their order; a cafe gets cafe ones', async () => {
    const drafts = memoryDraftStorage();
    await writeShortcuts(drafts, 's1', ['gst', 'addStock']);
    const client = fakeClient({ dashboard: async () => DASHBOARD });
    const first = renderScreen(<HomeScreen />, { client, drafts });
    await waitFor(() => expect(shortcutIds()).toEqual(['gst', 'addStock']));
    first.unmount();

    renderScreen(<HomeScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, shopId: 's2', verticalId: 'cafe' } },
    });
    await waitFor(() =>
      expect(shortcutIds().slice(0, 4)).toEqual([
        'cafeTables',
        'cafeSoldOut',
        'cafeCount',
        'cafeThrowAway',
      ]),
    );
    fireEvent.click(screen.getByTestId('home-shortcut-cafeTables'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeTables');
  });

  it('opens Profile from the icon, and Low stock from See all', async () => {
    const client = fakeClient({ dashboard: async () => DASHBOARD });
    renderScreen(<HomeScreen />, { client, bill: false });
    fireEvent.click(screen.getByTestId('home-profile'));
    expect(navigation.navigate).toHaveBeenCalledWith('Profile');
    fireEvent.click(await screen.findByTestId('home-low-stock-all'));
    expect(navigation.navigate).toHaveBeenCalledWith('LowStock');
  });

  it('the chart says today in words, a tapped day after a tap, and draws no bar for nothing', async () => {
    const client = fakeClient({ dashboard: async () => DASHBOARD });
    renderScreen(<HomeScreen />, { client, bill: false });
    const detail = await screen.findByTestId('home-chart-detail');
    expect(detail.textContent).toBe('Today\u00a0· ₹\u00a0686.00\u00a0· 4\u00a0bills');
    fireEvent.click(screen.getByTestId('home-chart-day-1'));
    expect(detail.textContent).toBe('Wed, 30\u00a0Dec\u00a0· ₹\u00a01,372.00\u00a0· 6\u00a0bills');
    expect(screen.queryByTestId('home-chart-bar-0')).toBeNull();
    expect(screen.getByTestId('home-chart-bar-1')).toBeTruthy();
    expect(screen.getByTestId('home-chart-bar-2')).toBeTruthy();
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
