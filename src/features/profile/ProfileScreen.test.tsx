import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { renderScreen } from '../../../test-support/screen-harness';
import { ProfileScreen } from './ProfileScreen';

describe('ProfileScreen', () => {
  it('shows the shop, the role, the user and the app version, with a back arrow', () => {
    renderScreen(<ProfileScreen />, { bill: false });
    expect(screen.getByTestId('account-top-bar-title').textContent).toBe('Profile');
    expect(screen.getByTestId('account-shop').textContent).toContain('Sharma General Store');
    expect(screen.getByTestId('account-shop').textContent).toContain('Owner');
    expect(screen.getByTestId('more-user').textContent).toContain('Rakesh Sharma');
    expect(screen.getByTestId('more-version').textContent).toBe('StockKart 0.1.0');
    fireEvent.click(screen.getByTestId('account-back'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('switches shop and opens Shop profile and My Plan', () => {
    const { session } = renderScreen(<ProfileScreen />, { bill: false });
    fireEvent.click(screen.getByTestId('more-shop'));
    expect(session.showShops).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('account-shop-profile'));
    expect(navigation.navigate).toHaveBeenCalledWith('ShopProfile');
    fireEvent.click(screen.getByTestId('account-plan'));
    expect(navigation.navigate).toHaveBeenCalledWith('MyPlan');
  });

  it('offers System, Light and Dark', () => {
    renderScreen(<ProfileScreen />, { bill: false });
    expect(screen.getByTestId('more-theme-system')).toBeTruthy();
    expect(screen.getByTestId('more-theme-light')).toBeTruthy();
    expect(screen.getByTestId('more-theme-dark')).toBeTruthy();
  });

  it('signs out only after the confirm', async () => {
    const { session, services } = renderScreen(<ProfileScreen />, { bill: false });
    fireEvent.click(screen.getByTestId('more-sign-out'));
    expect(session.signOut).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('more-sign-out-sheet-confirm'));
    await waitFor(() => expect(session.signOut).toHaveBeenCalled());
    expect(services.invoices.clear).toHaveBeenCalled();
  });
});
