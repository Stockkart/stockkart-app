import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { GSTIN_LOOKUP_DELAY_MS } from './GstinLookupLine';
import { VendorFormScreen } from './VendorFormScreen';

const RECORD = {
  gstin: '29ABCDE1234F1ZW',
  valid: true,
  verified: true,
  verificationAvailable: true,
  status: 'Active',
  legalName: 'Karnataka Traders Pvt Ltd',
  tradeName: 'Karnataka Traders',
  stateName: 'Karnataka',
  address: '12 MG Road',
  city: 'Bengaluru',
  pincode: '560001',
};

const WITH_TAXES = async () => ({ role: 'OWNER', owner: true, modules: { taxes: true } });

describe('vendor form: GSTIN lookup and business type', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('looks a complete GSTIN up and fills the form only on "Use these details"', async () => {
    const client = fakeClient({ shopAccess: WITH_TAXES, gstinLookup: async () => RECORD });
    renderScreen(<VendorFormScreen />, { client });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.change(screen.getByTestId('vendor-form-gstin-input'), {
      target: { value: '29abcde1234f1zw' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(GSTIN_LOOKUP_DELAY_MS + 10);
    });
    expect(client.gstinLookup).toHaveBeenCalledWith('29ABCDE1234F1ZW');
    expect((await screen.findByTestId('vendor-form-gstin-lookup-text')).textContent).toContain(
      'Karnataka Traders Pvt Ltd',
    );
    expect((screen.getByTestId('vendor-form-name-input') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByTestId('vendor-form-gstin-lookup-use'));
    expect((screen.getByTestId('vendor-form-name-input') as HTMLInputElement).value).toBe(
      'Karnataka Traders',
    );
    expect((screen.getByTestId('vendor-form-city-input') as HTMLInputElement).value).toBe(
      'Bengaluru',
    );
    expect((screen.getByTestId('vendor-form-pincode-input') as HTMLInputElement).value).toBe(
      '560001',
    );
  });

  it('without the Taxes module the GST network is not asked', async () => {
    const client = fakeClient({ gstinLookup: async () => RECORD });
    renderScreen(<VendorFormScreen />, { client });
    fireEvent.change(screen.getByTestId('vendor-form-gstin-input'), {
      target: { value: '29ABCDE1234F1ZW' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(GSTIN_LOOKUP_DELAY_MS + 10);
    });
    expect(client.gstinLookup).not.toHaveBeenCalled();
    expect(screen.queryByTestId('vendor-form-gstin-lookup')).toBeNull();
  });

  it('sends the business type that was picked', async () => {
    const client = fakeClient({ createVendor: async () => ({ vendorId: 'v9', name: 'Ravi' }) });
    renderScreen(<VendorFormScreen />, { client });
    fireEvent.change(screen.getByTestId('vendor-form-name-input'), { target: { value: 'Ravi' } });
    fireEvent.change(screen.getByTestId('vendor-form-phone-input'), {
      target: { value: '9812345678' },
    });
    fireEvent.change(screen.getByTestId('vendor-form-gstin-input'), {
      target: { value: '29ABCDE1234F1ZW' },
    });
    fireEvent.click(screen.getByTestId('vendor-form-more'));
    fireEvent.click(screen.getByTestId('vendor-form-type-button'));
    fireEvent.click(screen.getByTestId('vendor-form-type-sheet-option-DISTRIBUTOR'));
    fireEvent.click(screen.getByTestId('vendor-form-save'));
    await waitFor(() =>
      expect(client.createVendor).toHaveBeenCalledWith({
        name: 'Ravi',
        contactPhone: '9812345678',
        gstinUin: '29ABCDE1234F1ZW',
        businessType: 'DISTRIBUTOR',
        postalAddress: { stateCode: '29' },
      }),
    );
  });
});
