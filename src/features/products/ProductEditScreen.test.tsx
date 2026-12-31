import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InventoryItem, ShopAccess } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { ProductEditScreen } from './ProductEditScreen';

const CROCIN: InventoryItem = {
  id: 'lot1',
  lotId: 'LOT-1',
  barcode: '8901',
  name: 'Crocin 500',
  companyName: 'GSK',
  maximumRetailPrice: 30,
  priceToRetail: 28,
  currentCount: 10,
  hsn: '3004',
  verticalFields: { batchNo: 'B12', expiryDate: '2027-03-31T00:00:00Z' },
};

const PHARMACY = {
  verticalId: 'medical',
  entities: {
    inventory: {
      fields: [
        { key: 'batchNo', label: 'Batch Number', type: 'string', storage: 'extension' },
        { key: 'expiryDate', label: 'Expiry Date', type: 'date', storage: 'extension' },
        { key: 'companyName', label: 'Company Name', type: 'string', storage: 'core' },
      ],
    },
  },
};

const member = (editableFields: string[]): ShopAccess => ({
  role: 'CASHIER',
  owner: false,
  productSearch: {
    canView: true,
    canEdit: true,
    editMode: 'PERMISSION_BASED',
    canEditAll: false,
    editableFields,
  },
});

const input = (id: string) => screen.getByTestId(`${id}-input`) as HTMLInputElement;

describe('ProductEditScreen', () => {
  it('an owner changes details and the shop’s own fields; only what changed is sent', async () => {
    route.params = { item: CROCIN };
    const client = fakeClient({
      shopSchemaFull: async () => PHARMACY,
      updateProduct: async () => CROCIN,
    });
    renderScreen(<ProductEditScreen />, { client });
    expect(screen.getByTestId('product-edit-top-bar').textContent).toContain('Edit details');
    // The pharmacy's batch box arrives with the shop's fields.
    await screen.findByTestId('product-edit-batchNo');
    expect(input('product-edit-name').value).toBe('Crocin 500');
    expect(input('product-edit-batchNo').value).toBe('B12');
    expect(screen.getByTestId('product-edit-expiryDate').textContent).toContain(
      '31\u00a0Mar\u00a02027',
    );
    fireEvent.change(input('product-edit-location'), { target: { value: 'Rack 3' } });
    // An HSN box keeps digits only.
    fireEvent.change(input('product-edit-hsn'), { target: { value: '3004.90' } });
    expect(input('product-edit-hsn').value).toBe('300490');
    fireEvent.change(input('product-edit-batchNo'), { target: { value: 'B13' } });
    fireEvent.click(screen.getByTestId('product-edit-save'));
    await waitFor(() =>
      expect(client.updateProduct).toHaveBeenCalledWith('lot1', {
        location: 'Rack 3',
        hsn: '300490',
        verticalFields: { batchNo: 'B13' },
      }),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('shows only the boxes the member was granted', async () => {
    route.params = { item: CROCIN };
    const client = fakeClient({
      shopSchemaFull: async () => PHARMACY,
      shopAccess: async () => member(['location', 'expiryDate']),
    });
    renderScreen(<ProductEditScreen />, { client });
    expect(await screen.findByTestId('product-edit-location')).toBeTruthy();
    expect(screen.getByTestId('product-edit-expiryDate')).toBeTruthy();
    expect(screen.queryByTestId('product-edit-name')).toBeNull();
    expect(screen.queryByTestId('product-edit-barcode')).toBeNull();
    expect(screen.queryByTestId('product-edit-batchNo')).toBeNull();
  });

  it('says so when the member may change nothing, with no dead Save', async () => {
    route.params = { item: CROCIN };
    const client = fakeClient({ shopAccess: async () => member([]) });
    renderScreen(<ProductEditScreen />, { client });
    expect(await screen.findByTestId('product-edit-view-only')).toBeTruthy();
    expect(screen.queryByTestId('product-edit-save')).toBeNull();
  });

  it('Save with something wrong names it under the field; nothing changed is said, not sent', async () => {
    route.params = { item: CROCIN };
    const client = fakeClient({ updateProduct: async () => CROCIN });
    renderScreen(<ProductEditScreen />, { client });
    await screen.findByTestId('product-edit-name');
    fireEvent.click(screen.getByTestId('product-edit-save'));
    expect(await screen.findByTestId('product-edit-note')).toBeTruthy();
    fireEvent.change(input('product-edit-name'), { target: { value: ' ' } });
    fireEvent.change(input('product-edit-hsn'), { target: { value: '30049' } });
    fireEvent.click(screen.getByTestId('product-edit-save'));
    expect(screen.getByTestId('product-edit-name-error').textContent).toBe('Enter this.');
    expect(screen.getByTestId('product-edit-hsn-error').textContent).toContain('4, 6 or 8');
    // A message goes as soon as its field is corrected.
    fireEvent.change(input('product-edit-name'), { target: { value: 'Crocin 650' } });
    expect(screen.queryByTestId('product-edit-name-error')).toBeNull();
    expect(client.updateProduct).not.toHaveBeenCalled();
  });

  it('makes a new barcode from the shop’s pool and shows a refusal word for word', async () => {
    route.params = { item: CROCIN };
    const client = fakeClient({
      generateBarcodes: async () => [{ code: '2900000000017', status: 'UNUSED' }],
      updateProduct: async () => {
        throw new ServerRefusal(400, 'Barcode 2900000000017 is already used by another product');
      },
    });
    renderScreen(<ProductEditScreen />, { client });
    fireEvent.click(await screen.findByTestId('product-edit-make-barcode'));
    await waitFor(() => expect(input('product-edit-barcode').value).toBe('2900000000017'));
    expect(client.generateBarcodes).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTestId('product-edit-save'));
    expect((await screen.findByTestId('product-edit-error')).textContent).toContain(
      'Barcode 2900000000017 is already used by another product',
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});
