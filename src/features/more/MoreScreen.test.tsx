import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { MoreScreen } from './MoreScreen';

describe('MoreScreen (the Menu tab)', () => {
  it('shows pages as tiles named like their screens, under phone groups', () => {
    renderScreen(<MoreScreen />, { bill: false });
    expect(screen.getByTestId('more-page-/dashboard/product-entry').textContent).toBe('Add stock');
    expect(screen.getByTestId('more-page-/dashboard/inventory-alert').textContent).toBe(
      'Low stock',
    );
    expect(screen.getByTestId('more-group-stock').textContent).toContain('Stock');
    expect(screen.getByTestId('more-group-sales').textContent).toContain('Sales and returns');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/product-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/restock'));
    expect(navigation.navigate).toHaveBeenCalledWith('Restock');
    // What the tabs do is not repeated here.
    expect(screen.queryByTestId('more-page-/dashboard/scan-sell')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/cafe-orders')).toBeNull();
  });

  it('has Staff once (the hub) and Team once', () => {
    renderScreen(<MoreScreen />, { bill: false });
    fireEvent.click(screen.getByTestId('more-page-/dashboard/hr/attendance'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffHome');
    expect(screen.queryByTestId('more-page-/dashboard/hr/payroll')).toBeNull();
    expect(screen.getByTestId('more-group-staff').querySelectorAll('[role="button"]').length).toBe(
      1,
    );
    fireEvent.click(screen.getByTestId('more-page-/dashboard/shop-users'));
    expect(navigation.navigate).toHaveBeenCalledWith('Team');
    expect(screen.queryByTestId('more-page-/dashboard/invitations')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/join-requests')).toBeNull();
  });

  it('Profile (switch shop, theme, sign out) is in the Shop group, not loose on the tab', () => {
    renderScreen(<MoreScreen />, { bill: false });
    expect(screen.queryByTestId('more-sign-out')).toBeNull();
    expect(screen.queryByTestId('more-theme')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/shops'));
    expect(navigation.navigate).toHaveBeenCalledWith('Profile');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/profile'));
    expect(navigation.navigate).toHaveBeenCalledWith('ShopProfile');
  });

  it('pages that only open the website are in one closed group at the bottom', () => {
    const { services } = renderScreen(<MoreScreen />, { bill: false });
    expect(screen.queryByTestId('more-page-/dashboard/whatsapp-marketing')).toBeNull();
    expect(screen.getByTestId('more-computer-toggle').textContent).toContain('On the computer');
    fireEvent.click(screen.getByTestId('more-computer-toggle'));
    expect(screen.getByTestId('more-page-/dashboard/whatsapp-marketing').textContent).toContain(
      'Opens the website',
    );
    fireEvent.click(screen.getByTestId('more-page-/dashboard/whatsapp-marketing'));
    expect(services.openUrl).toHaveBeenCalledWith(
      'https://stockkart.co.in/dashboard/whatsapp-marketing',
    );
  });

  it('search filters the pages in place, by name, old website name and everyday words', () => {
    renderScreen(<MoreScreen />, { bill: false });
    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'product entry' } });
    expect(screen.queryByTestId('more-group-stock')).toBeNull();
    expect(screen.getByTestId('more-results').querySelectorAll('[role="button"]').length).toBe(1);
    fireEvent.click(screen.getByTestId('more-page-/dashboard/product-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');

    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'salary' } });
    expect(screen.getByTestId('more-results').textContent).toBe('Staff');

    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'whatsapp' } });
    expect(screen.queryByTestId('more-results')).toBeNull();
    expect(screen.getByTestId('more-results-computer').textContent).toContain('WhatsApp Marketing');

    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'zzzqq' } });
    expect(screen.getByTestId('more-no-match').textContent).toContain('zzzqq');

    fireEvent.click(screen.getByTestId('more-search-clear'));
    expect(screen.getByTestId('more-group-stock')).toBeTruthy();
  });

  it('a cafe shop gets its cafe screens first; selling is its Orders tab (wave 7)', () => {
    renderScreen(<MoreScreen />, {
      bill: false,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    expect(screen.queryByTestId('more-page-/dashboard/cafe-orders')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/scan-sell')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/pricing')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/menu'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeSoldOut');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/cafe-throw-away'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeThrowAway');
    // parity: cafe: Recipes has its own screen now.
    fireEvent.click(screen.getByTestId('more-page-/dashboard/cafe-recipes'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeRecipes');
  });

  // --- wave 4: gated pages ---
  it('wave 4: hides reports the user cannot open, opens the rest natively', async () => {
    const client = fakeClient({
      shopAccess: async () => ({
        role: 'MANAGER',
        owner: false,
        modules: { analytics: false, mis: true, accounting: true, taxes: true },
      }),
      planEntitlements: async () => ({ features: ['CREDIT_BALANCE'], enforcement: 'ENFORCE' }),
    });
    renderScreen(<MoreScreen />, { client });
    fireEvent.click(await screen.findByTestId('more-page-/dashboard/mis/vendor-money'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorMoney');
    expect(screen.queryByTestId('more-page-/dashboard/analytics')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/accounting')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/taxes'));
    expect(navigation.navigate).toHaveBeenCalledWith('GstReturns');
  });

  it('wave 4: gated pages wait hidden until the access has loaded', () => {
    renderScreen(<MoreScreen />, { bill: false });
    expect(screen.queryByTestId('more-page-/dashboard/mis/stock')).toBeNull();
    expect(screen.getByTestId('more-page-/dashboard/product-entry')).toBeTruthy();
  });

  // --- parity: search and products ---
  it('searching "product search" finds the Products tab and jumps to it', async () => {
    renderScreen(<MoreScreen />);
    // The tabs are not tiles of the Menu.
    expect(screen.queryByTestId('more-page-/dashboard/product-search')).toBeNull();
    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'product search' } });
    const tile = await screen.findByTestId('more-page-/dashboard/product-search');
    expect(tile.textContent).toContain('Products');
    fireEvent.click(tile);
    expect(navigation.navigate).toHaveBeenCalledWith('Main', { screen: 'Products' });
    fireEvent.change(screen.getByTestId('more-search'), { target: { value: 'credit' } });
    fireEvent.click(await screen.findByTestId('more-page-/dashboard/credit'));
    expect(navigation.navigate).toHaveBeenCalledWith('Main', { screen: 'Credit' });
  });
  // --- end parity: search and products ---
});
