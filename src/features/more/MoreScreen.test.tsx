import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { MoreScreen } from './MoreScreen';

describe('MoreScreen', () => {
  it('lists the web menu: phone screens open, the rest open the website', () => {
    const { services } = renderScreen(<MoreScreen />, { bill: false });
    expect(screen.getByTestId('more-page-/dashboard/whatsapp-marketing').textContent).toContain(
      'Opens the website',
    );
    expect(screen.queryByTestId('more-page-/dashboard/scan-sell')).toBeNull();
    expect(screen.queryByTestId('more-page-/dashboard/cafe-orders')).toBeNull();
    fireEvent.click(screen.getByTestId('more-page-/dashboard/whatsapp-marketing'));
    expect(services.openUrl).toHaveBeenCalledWith(
      'https://stockkart.co.in/dashboard/whatsapp-marketing',
    );
    fireEvent.click(screen.getByTestId('more-page-/dashboard/product-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('StockEntry');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/restock'));
    expect(navigation.navigate).toHaveBeenCalledWith('Restock');
  });

  it('a cafe shop also gets its cafe pages and Scan and Sell', () => {
    renderScreen(<MoreScreen />, {
      bill: false,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    expect(screen.getByTestId('more-page-/dashboard/cafe-orders')).toBeTruthy();
    expect(screen.getByTestId('more-page-/dashboard/scan-sell')).toBeTruthy();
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

  // wave 5
  it('has one Staff entry, and the HR menu pages open their phone screens', () => {
    renderScreen(<MoreScreen />, { bill: false });
    fireEvent.click(screen.getByTestId('more-staff'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffHome');
    fireEvent.click(screen.getByTestId('more-page-/dashboard/hr/payroll'));
    expect(navigation.navigate).toHaveBeenCalledWith('StaffSalaries');
  });
});
