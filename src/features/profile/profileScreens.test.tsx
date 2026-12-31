import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ShopDetail } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { EditShopProfileScreen } from './EditShopProfileScreen';
import { ShopProfileScreen } from './ShopProfileScreen';

const SHOP: ShopDetail = {
  shopId: 's1',
  name: 'Sharma General Store',
  tagline: 'Fresh every day',
  contactPhone: '9876543210',
  gstinNo: '29ABCDE1234F1ZW',
  location: {
    primaryAddress: '12 MG Road',
    state: 'Karnataka',
    city: 'Bengaluru',
    pin: '560001',
    country: 'IND',
  },
  shopType: 'RETAILER',
  verticalId: 'grocery',
  status: 'ACTIVE',
};

describe('Shop profile', () => {
  it('shows the details; the owner gets Edit', async () => {
    const client = fakeClient({ activeShop: async () => SHOP });
    const { services } = renderScreen(<ShopProfileScreen />, { client });
    expect((await screen.findByTestId('profile-tagline')).textContent).toBe('Fresh every day');
    expect(screen.getByTestId('profile-row-gstin').textContent).toContain('29ABCDE1234F1ZW');
    fireEvent.click(await screen.findByTestId('profile-edit'));
    expect(navigation.navigate).toHaveBeenCalledWith('EditShopProfile');
    fireEvent.click(screen.getByTestId('profile-web'));
    expect(services.openUrl).toHaveBeenCalledWith('https://stockkart.co.in/dashboard/profile');
  });

  it('a member who is not the owner gets no Edit', async () => {
    const client = fakeClient({
      activeShop: async () => SHOP,
      shopAccess: async () => ({ role: 'MANAGER', owner: false }),
    });
    renderScreen(<ShopProfileScreen />, { client });
    await screen.findByTestId('profile-head');
    await waitFor(() => expect(client.shopAccess).toHaveBeenCalled());
    expect(screen.queryByTestId('profile-edit')).toBeNull();
  });

  it('edit: clears the tagline, keeps the country, shows the server refusal', async () => {
    const client = fakeClient({
      activeShop: async () => SHOP,
      updateActiveShop: async () => {
        throw new ServerRefusal(400, 'State is required when updating location');
      },
    });
    renderScreen(<EditShopProfileScreen />, { client });
    fireEvent.change(await screen.findByTestId('profile-tagline-field-input'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByTestId('profile-pin-input'), { target: { value: '56a0011' } });
    fireEvent.click(screen.getByTestId('profile-save'));
    await waitFor(() =>
      expect(client.updateActiveShop).toHaveBeenCalledWith({
        tagline: '',
        location: {
          primaryAddress: '12 MG Road',
          secondaryAddress: null,
          city: 'Bengaluru',
          state: 'Karnataka',
          pin: '560011',
          country: 'IND',
        },
      }),
    );
    expect((await screen.findByTestId('profile-edit-error')).textContent).toContain(
      'State is required',
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('edit: the state is picked from the same list as vendors and customers', async () => {
    const client = fakeClient({ activeShop: async () => SHOP, updateActiveShop: async () => SHOP });
    renderScreen(<EditShopProfileScreen />, { client });
    fireEvent.click(await screen.findByTestId('profile-state-button'));
    fireEvent.click(await screen.findByTestId('profile-state-sheet-option-Kerala'));
    fireEvent.click(screen.getByTestId('profile-save'));
    await waitFor(() =>
      expect(client.updateActiveShop).toHaveBeenCalledWith(
        expect.objectContaining({ location: expect.objectContaining({ state: 'Kerala' }) }),
      ),
    );
  });
});
