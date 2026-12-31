import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { MoreScreen } from './MoreScreen';

describe('MoreScreen', () => {
  it('lists the web menu: phone screens open, the rest open the website', () => {
    const { services } = renderScreen(<MoreScreen />, { bill: false });
    expect(screen.getByTestId('more-page-/dashboard/accounting/journal').textContent).toContain(
      'Opens the website',
    );
    expect(screen.queryByTestId('more-page-/dashboard/scan-sell')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/cafe-orders')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/taxes'));
    expect(services.openUrl).toHaveBeenCalledWith('https://stockkart.co.in/dashboard/taxes');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/product-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/restock'));
    expect(navigation.navigate).toHaveBeenCalledWith('Restock');
  });

  it('a cafe shop gets its cafe screens; selling is its Orders tab (wave 7)', () => {
    renderScreen(<MoreScreen />, {
      bill: false,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    expect(screen.queryByTestId('more-page-/dashboard/cafe-orders')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/scan-sell')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/menu'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeSoldOut');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/cafe-throw-away'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeThrowAway');
    expect(screen.getByTestId('more-page-/dashboard/cafe-recipes').textContent).toContain(
      'Opens the website',
    );
  });

  it('switch shop and sign out (after a confirm)', async () => {
    const { session } = renderScreen(<MoreScreen />, { bill: false });
    expect(screen.getByTestId('more-shop').textContent).toContain('Sharma General Store');
    fireEvent.click(screen.getByTestId('more-shop'));
    expect(session.showShops).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('more-sign-out'));
    expect(session.signOut).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('more-sign-out-sheet-confirm'));
    await waitFor(() => expect(session.signOut).toHaveBeenCalled());
  });
});
