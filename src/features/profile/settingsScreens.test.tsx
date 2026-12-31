import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { InvoicePrintSettings } from '../../api/setupContracts';
import { ServerRefusal } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { InvoiceSettingsScreen } from './InvoiceSettingsScreen';
import { MyAccountScreen } from './MyAccountScreen';
import { ProfileScreen } from './ProfileScreen';
import {
  accountErrors,
  canEditPrintSettings,
  fieldGroups,
  passwordErrors,
  printFormOf,
  printUpdate,
} from './settingsView';

const SETTINGS: InvoicePrintSettings = {
  defaultPrinterType: 'NORMAL',
  footerNote: 'Thank you',
  regularFields: { showShopPhone: true, showTaxDetails: true, showAmountInWords: false },
  basicFields: { showShopPhone: true },
};

describe('settingsView', () => {
  it('sends only what changed, a changed field list whole', () => {
    const form = printFormOf(SETTINGS);
    expect(printUpdate(SETTINGS, form)).toBeNull();
    expect(printUpdate(SETTINGS, { ...form, printer: 'THERMAL_3INCH' })).toEqual({
      defaultPrinterType: 'THERMAL_3INCH',
    });
    expect(
      printUpdate(SETTINGS, {
        ...form,
        footerNote: '',
        regular: { ...form.regular, showAmountInWords: true },
      }),
    ).toEqual({
      footerNote: '',
      regularFields: { showShopPhone: true, showTaxDetails: true, showAmountInWords: true },
    });
  });

  it('shows a switch only for a flag the server sent', () => {
    const groups = fieldGroups(SETTINGS.regularFields);
    expect(groups.map((g) => g.rows.map((r) => r.key))).toEqual([
      ['showShopPhone'],
      ['showTaxDetails', 'showAmountInWords'],
    ]);
    expect(fieldGroups(null)).toEqual([]);
  });

  it('the owner, admins and managers may save', () => {
    expect(canEditPrintSettings('MANAGER')).toBe(true);
    expect(canEditPrintSettings('CASHIER')).toBe(false);
  });

  it('checks the name, the phone and the passwords before the server does', () => {
    expect(accountErrors('', '123')).toEqual({
      name: 'Enter your name.',
      phone: 'Enter a 10-digit mobile number.',
    });
    expect(accountErrors('Ravi', '9812345678')).toEqual({});
    expect(passwordErrors('', 'short', 'x')).toMatchObject({
      current: 'Enter your current password.',
      next: 'Use at least 8 characters.',
      again: 'The two new passwords are not the same.',
    });
    expect(passwordErrors('Old#12345', 'Old#12345', 'Old#12345').next).toContain('different');
    expect(passwordErrors('Old#12345', 'New#12345', 'New#12345')).toEqual({});
  });
});

describe('InvoiceSettingsScreen', () => {
  it('changes the paper and a switch, and saves only those', async () => {
    const client = fakeClient({
      invoicePrintSettings: async () => SETTINGS,
      invoiceSeries: async () => ({ nextPreview: 'INV-0043' }),
      saveInvoicePrintSettings: async () => SETTINGS,
    });
    renderScreen(<InvoiceSettingsScreen />, { client });
    expect((await screen.findByTestId('print-settings-printer')).textContent).toBe('A4 paper');
    expect((await screen.findByTestId('print-settings-next')).textContent).toBe('INV-0043');
    fireEvent.click(screen.getByTestId('print-settings-save'));
    expect(screen.getByTestId('print-settings-notice').textContent).toBe('Nothing was changed.');
    fireEvent.click(screen.getByTestId('print-settings-printer-row'));
    fireEvent.click(screen.getByTestId('print-settings-printer-sheet-option-THERMAL_3INCH'));
    fireEvent.click(screen.getByTestId('print-settings-regular-showAmountInWords'));
    fireEvent.click(screen.getByTestId('print-settings-save'));
    await waitFor(() =>
      expect(client.saveInvoicePrintSettings).toHaveBeenCalledWith({
        defaultPrinterType: 'THERMAL_3INCH',
        regularFields: { showShopPhone: true, showTaxDetails: true, showAmountInWords: true },
      }),
    );
  });

  it('a cashier reads the settings and has no Save', async () => {
    const client = fakeClient({ invoicePrintSettings: async () => SETTINGS });
    renderScreen(<InvoiceSettingsScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, role: 'CASHIER' } },
    });
    expect(await screen.findByTestId('print-settings-read')).toBeTruthy();
    expect(screen.queryByTestId('print-settings-save')).toBeNull();
  });
});

describe('MyAccountScreen', () => {
  it('saves the name and phone', async () => {
    const client = fakeClient({
      myAccount: async () => ({ userId: 'u1', name: 'Rakesh', email: 'r@shop.in', phone: '' }),
      saveMyAccount: async () => ({ userId: 'u1' }),
    });
    renderScreen(<MyAccountScreen />, { client });
    expect((await screen.findByTestId('my-account-email')).textContent).toBe('r@shop.in');
    fireEvent.click(screen.getByTestId('my-account-save'));
    expect(screen.getByTestId('my-account-phone-error').textContent).toBe(
      'Enter a 10-digit mobile number.',
    );
    fireEvent.change(screen.getByTestId('my-account-phone-input'), {
      target: { value: '9812345678' },
    });
    fireEvent.click(screen.getByTestId('my-account-save'));
    await waitFor(() => expect(client.saveMyAccount).toHaveBeenCalledWith('Rakesh', '9812345678'));
  });

  it("changes the password and shows the server's refusal word for word", async () => {
    let wrong = true;
    const client = fakeClient({
      myAccount: async () => ({ userId: 'u1', name: 'Rakesh', email: 'r@shop.in', phone: '' }),
      changePassword: async () => {
        if (wrong) throw new ServerRefusal(400, 'Current password is incorrect');
      },
    });
    renderScreen(<MyAccountScreen />, { client });
    fireEvent.click(await screen.findByTestId('my-account-password-toggle'));
    fireEvent.click(screen.getByTestId('my-account-change-password'));
    expect(client.changePassword).not.toHaveBeenCalled();
    for (const [id, value] of [
      ['current', 'Old#12345'],
      ['next', 'New#12345'],
      ['again', 'New#12345'],
    ]) {
      fireEvent.change(screen.getByTestId(`my-account-${id}-input`), { target: { value } });
    }
    fireEvent.click(screen.getByTestId('my-account-change-password'));
    expect((await screen.findByTestId('my-account-error')).textContent).toContain(
      'Current password is incorrect',
    );
    wrong = false;
    fireEvent.click(screen.getByTestId('my-account-change-password'));
    expect((await screen.findByTestId('my-account-notice')).textContent).toBe('Password changed.');
    expect(client.changePassword).toHaveBeenLastCalledWith('Old#12345', 'New#12345');
  });
});

describe('Profile', () => {
  it('has My account', () => {
    renderScreen(<ProfileScreen />);
    fireEvent.click(screen.getByTestId('account-my-account'));
    expect(navigation.navigate).toHaveBeenCalledWith('MyAccount');
  });
});
