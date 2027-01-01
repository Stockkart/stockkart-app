/** Parity: cafe (tables). Render tests of Tables & QR, a table, QR ordering settings and the count report. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Share } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CafeTable } from '../../../api/cafeContracts';
import type { CafeQrSettings } from '../../../api/cafeTableContracts';
import { ServerRefusal } from '../../../api/transport';
import { navigation, route } from '../../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../../test-support/screen-harness';
import { CafeCountScreen } from '../CafeCountScreen';
import { CafeTablesScreen } from '../CafeTablesScreen';
import { CafeCountReportScreen } from './CafeCountReportScreen';
import { CafeQrSettingsScreen } from './CafeQrSettingsScreen';
import { CafeTableScreen } from './CafeTableScreen';
import { pickScannerPicture } from './expoScannerPicture';

vi.mock('./expoScannerPicture', () => ({
  pickScannerPicture: vi.fn(async () => ({ kind: 'cancelled' })),
}));

const CAFE = {
  phase: 'ready' as const,
  user: USER,
  shop: { ...SHOP, shopName: 'Sharma Cafe', verticalId: 'cafe' },
};
const STAFF_ACCESS = async () => ({
  role: 'CASHIER',
  owner: false,
  stockCorrection: { canCreate: true, canApprove: false },
});

const T1: CafeTable = {
  id: 't1',
  name: 'T1',
  active: true,
  sortOrder: 0,
  color: 'teal',
  qrToken: 'tok1',
  orderUrl: 'https://order.test/sharma-cafe/tok1',
};
const T2: CafeTable = { ...T1, id: 't2', name: 'T2', color: null, qrToken: 'tok2', active: false };

const SETTINGS: CafeQrSettings = {
  enabled: true,
  paymentTiming: 'PAY_LAST',
  showUpi: false,
  upiId: null,
  upiQrImageUrl: null,
  upiQrPhotoKey: null,
  multipleCustomersPerTable: true,
  updatedAt: null,
};

const refusal = (message: string, status = 400) => new ServerRefusal(status, message);
const shared = () => (Share as unknown as { shared: Array<{ message: string }> }).shared;
const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

beforeEach(() => {
  shared().length = 0;
});

describe('Tables & QR', () => {
  it('lists the tables with their state and colour, the settings in one line, and opens a table', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1, T2],
      cafeQrSettings: async () => SETTINGS,
    });
    renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    expect(plain((await screen.findByTestId('cafe-tables-count')).textContent)).toBe('Tables · 2');
    expect(plain(screen.getByTestId('cafe-tables-settings-line').textContent)).toBe(
      'On · Pay last · Many guests a table · UPI hidden',
    );
    expect(screen.getByTestId('cafe-table-t1-line').textContent).toBe('Colour: Teal');
    expect(screen.getByTestId('cafe-table-t1-switch').textContent).toBe('Taking phone orders');
    expect(screen.getByTestId('cafe-table-t2-switch').textContent).toBe('Phone orders stopped');
    fireEvent.click(screen.getByTestId('cafe-table-t1'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeTable', { tableId: 't1' });
    fireEvent.click(screen.getByTestId('cafe-tables-settings'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeQrSettings');
  });

  it('adds several tables in order, starting after the highest number', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1, T2, { ...T1, id: 'g', name: 'Garden' }],
      createCafeTable: async (input: { name: string }) => ({ ...T1, id: input.name, ...input }),
    });
    renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-tables-add'));
    // A cafe that has tables opens on one table; many is one tap away.
    expect(screen.getByTestId('table-name-input')).toBeTruthy();
    fireEvent.click(screen.getByTestId('table-add-mode-many'));
    expect(screen.getByTestId('table-add-preview').textContent).toBe('Adds 4 tables: T3, T4 … T6');
    fireEvent.change(screen.getByTestId('table-add-to-input'), { target: { value: '4' } });
    expect(screen.getByTestId('table-name-save').textContent).toBe('Add 2 tables');
    fireEvent.click(screen.getByTestId('table-name-save'));
    await waitFor(() => expect(client.createCafeTable).toHaveBeenCalledTimes(2));
    expect(client.createCafeTable.mock.calls.map((c) => c[0])).toEqual([
      { name: 'T3' },
      { name: 'T4' },
    ]);
    expect((await screen.findByTestId('cafe-tables-said')).textContent).toBe('2 tables added');
    expect(screen.queryByTestId('table-name-save')).toBeNull();
  });

  it('a new cafe opens on many tables; taken names and a bad range block the press', async () => {
    const client = fakeClient({ cafeTables: async () => [] });
    const view = renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-tables-add'));
    expect(screen.getByTestId('table-add-preview').textContent).toBe('Adds 4 tables: T1, T2 … T4');
    fireEvent.change(screen.getByTestId('table-add-to-input'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('table-name-save'));
    expect(screen.getByTestId('table-add-problem').textContent).toBe(
      'Type the first and the last number, like 1 and 8.',
    );
    fireEvent.change(screen.getByTestId('table-add-to-input'), { target: { value: '60' } });
    expect(screen.queryByTestId('table-add-problem')).toBeNull();
    expect(screen.getByTestId('table-add-too-many').textContent).toBe('Up to 50 tables at a time.');
    expect(client.createCafeTable).not.toHaveBeenCalled();
    view.unmount();

    const taken = fakeClient({ cafeTables: async () => [T1, T2] });
    renderScreen(<CafeTablesScreen />, { client: taken, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-tables-add'));
    fireEvent.click(screen.getByTestId('table-add-mode-many'));
    fireEvent.change(screen.getByTestId('table-add-from-input'), { target: { value: '2' } });
    expect(screen.getByTestId('table-add-taken').textContent).toContain('Already a table: T2');
    fireEvent.click(screen.getByTestId('table-name-save'));
    expect(taken.createCafeTable).not.toHaveBeenCalled();
  });

  it('stops at the first table the server refuses and says how far it got, in its words', async () => {
    let n = 0;
    const client = fakeClient({
      cafeTables: async () => [],
      createCafeTable: async (input: { name: string }) => {
        n += 1;
        if (n === 2) throw refusal('A shop can have at most 200 tables');
        return { ...T1, id: input.name, ...input };
      },
    });
    renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-tables-add'));
    fireEvent.click(screen.getByTestId('table-name-save'));
    expect((await screen.findByTestId('table-add-refused')).textContent).toBe(
      'Added 1. T2: A shop can have at most 200 tables',
    );
    expect(client.createCafeTable).toHaveBeenCalledTimes(2);
  });
});

describe('A table', () => {
  beforeEach(() => {
    route.params = { tableId: 't1' };
  });

  it('shows the order link and shares it, and draws the QR code of the table', async () => {
    const client = fakeClient({ cafeTables: async () => [T1, T2] });
    const { services } = renderScreen(<CafeTableScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('table-qr-link')).textContent).toBe(T1.orderUrl);
    expect(screen.getByTestId('table-qr-name').textContent).toBe('T1');
    expect(screen.getByTestId('table-qr-code')).toBeTruthy();
    expect(screen.getByTestId('cafe-table-qr')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cafe-table-share'));
    await waitFor(() => expect(shared()).toHaveLength(1));
    expect(shared()[0]?.message).toBe(
      'Sharma Cafe, table T1: see the menu and order here https://order.test/sharma-cafe/tok1',
    );
    fireEvent.click(screen.getByTestId('cafe-table-open'));
    expect(services.openUrl).toHaveBeenCalledWith(T1.orderUrl);
  });

  it('owner: a new QR code asks first, then shows the new link', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1],
      regenerateCafeTableQr: async () => ({
        ...T1,
        qrToken: 'tok9',
        orderUrl: 'https://order.test/sharma-cafe/tok9',
      }),
    });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-table-new-qr'));
    expect(client.regenerateCafeTableQr).not.toHaveBeenCalled();
    expect(screen.getByTestId('cafe-table-new-qr-sheet').textContent).toContain(
      'The QR code printed for T1 stops working.',
    );
    fireEvent.click(screen.getByTestId('cafe-table-new-qr-sheet-confirm'));
    await waitFor(() => expect(client.regenerateCafeTableQr).toHaveBeenCalledWith('t1'));
    await waitFor(() =>
      expect(screen.getByTestId('table-qr-link').textContent).toBe(
        'https://order.test/sharma-cafe/tok9',
      ),
    );
    expect(screen.getByTestId('cafe-table-said').textContent).toContain('New QR code ready');
  });

  it('owner: delete asks first; a table with guests is refused in the server words', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1],
      deleteCafeTable: async () => {
        throw refusal('Table T1 has guests ordering. Disable it instead.');
      },
    });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-table-delete'));
    expect(client.deleteCafeTable).not.toHaveBeenCalled();
    expect(screen.getByTestId('cafe-table-delete-sheet').textContent).toContain(
      'Delete T1? Its QR code stops working.',
    );
    fireEvent.click(screen.getByTestId('cafe-table-delete-sheet-confirm'));
    expect((await screen.findByTestId('cafe-table-error')).textContent).toBe(
      'Table T1 has guests ordering. Disable it instead.',
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('owner: a deleted table goes back to the list', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1],
      deleteCafeTable: async () => undefined,
    });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-table-delete'));
    fireEvent.click(screen.getByTestId('cafe-table-delete-sheet-confirm'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(1));
    expect(client.deleteCafeTable).toHaveBeenCalledWith('t1');
  });

  it('staff: no new QR code and no delete, with the reason; switching and editing stay', async () => {
    const client = fakeClient({
      shopAccess: STAFF_ACCESS,
      cafeTables: async () => [T1],
      updateCafeTable: async (_id: string, input: object) => ({ ...T1, ...input }),
    });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    expect(await screen.findByTestId('cafe-table-owner-only')).toBeTruthy();
    expect(screen.queryByTestId('cafe-table-new-qr')).toBeNull();
    expect(screen.queryByTestId('cafe-table-delete')).toBeNull();
    fireEvent.click(screen.getByTestId('cafe-table-active'));
    await waitFor(() =>
      expect(client.updateCafeTable).toHaveBeenCalledWith('t1', { active: false }),
    );
    expect((await screen.findByTestId('cafe-table-said')).textContent).toBe(
      'T1: phone orders stopped',
    );
    expect(screen.getByTestId('table-qr-state').textContent).toBe('Phone orders stopped');
  });

  it('edit sends only what changed; a taken name is refused under the box', async () => {
    const client = fakeClient({
      cafeTables: async () => [T1],
      updateCafeTable: vi
        .fn()
        .mockRejectedValueOnce(refusal("Table with name 'T2' already exists", 409))
        .mockImplementation(async (_id: string, input: object) => ({ ...T1, ...input })),
    });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-table-edit'));
    // Nothing changed: Save only closes.
    fireEvent.click(screen.getByTestId('table-edit-save'));
    expect(client.updateCafeTable).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('cafe-table-edit'));
    fireEvent.change(screen.getByTestId('table-edit-name-input'), { target: { value: ' T2 ' } });
    fireEvent.click(screen.getByTestId('table-edit-save'));
    expect((await screen.findByTestId('table-edit-name-error')).textContent).toBe(
      "Table with name 'T2' already exists",
    );
    fireEvent.change(screen.getByTestId('table-edit-name-input'), { target: { value: 'T1' } });
    fireEvent.click(screen.getByTestId('table-edit-color-none'));
    fireEvent.click(screen.getByTestId('table-edit-save'));
    await waitFor(() =>
      expect(client.updateCafeTable).toHaveBeenLastCalledWith('t1', { color: '' }),
    );
    await waitFor(() => expect(screen.queryByTestId('table-edit-save')).toBeNull());
  });

  it('says so when the table is gone', async () => {
    const client = fakeClient({ cafeTables: async () => [T2] });
    renderScreen(<CafeTableScreen />, { client, state: CAFE });
    expect(await screen.findByTestId('cafe-table-gone')).toBeTruthy();
  });
});

describe('QR ordering settings', () => {
  it('owner: changes are saved as one document, and Saved is said', async () => {
    const client = fakeClient({
      cafeQrSettings: async () => SETTINGS,
      saveCafeQrSettings: async (input: object) => ({ ...SETTINGS, ...input }),
    });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('qr-settings-timing-line')).textContent).toBe(
      'Guests pay at the counter after eating.',
    );
    fireEvent.click(screen.getByTestId('qr-settings-timing-PAY_FIRST'));
    expect(screen.getByTestId('qr-settings-timing-line').textContent).toBe(
      'The kitchen ticket waits until you confirm the payment.',
    );
    fireEvent.click(screen.getByTestId('qr-settings-multiple'));
    expect(screen.getByTestId('qr-settings-multiple-line').textContent).toBe(
      'Only the first guest can order until their bill is done.',
    );
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    await waitFor(() =>
      expect(client.saveCafeQrSettings).toHaveBeenCalledWith({
        enabled: true,
        paymentTiming: 'PAY_FIRST',
        showUpi: false,
        upiId: null,
        upiQrImageUrl: null,
        upiQrPhotoKey: null,
        multipleCustomersPerTable: false,
      }),
    );
    expect(await screen.findByTestId('qr-settings-said')).toBeTruthy();
  });

  it('owner: showing UPI needs something to show, and a wrong UPI id is caught before the call', async () => {
    const client = fakeClient({
      cafeQrSettings: async () => SETTINGS,
      saveCafeQrSettings: async (input: object) => ({ ...SETTINGS, ...input }),
    });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('qr-settings-show-upi'));
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    expect(screen.getByTestId('qr-settings-upi-problem').textContent).toBe(
      'Add a UPI id or a scanner picture to show it.',
    );
    fireEvent.change(screen.getByTestId('qr-settings-upi-id-input'), { target: { value: 'shop' } });
    expect(screen.getByTestId('qr-settings-upi-id-error').textContent).toBe(
      'UPI id looks wrong, expected something like shop@okaxis',
    );
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    expect(client.saveCafeQrSettings).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('qr-settings-upi-id-input'), {
      target: { value: 'shop@okaxis' },
    });
    expect(screen.queryByTestId('qr-settings-upi-id-error')).toBeNull();
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    await waitFor(() => expect(client.saveCafeQrSettings).toHaveBeenCalledTimes(1));
    expect(client.saveCafeQrSettings.mock.calls[0]?.[0]).toMatchObject({
      showUpi: true,
      upiId: 'shop@okaxis',
    });
  });

  it('owner: a refusal is shown word for word and the form keeps what was typed', async () => {
    const client = fakeClient({
      cafeQrSettings: async () => SETTINGS,
      saveCafeQrSettings: async () => {
        throw refusal('Upload the scanner picture again');
      },
    });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('qr-settings-enabled'));
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    expect((await screen.findByTestId('qr-settings-error')).textContent).toBe(
      'Upload the scanner picture again',
    );
    expect(screen.getByTestId('qr-settings-enabled-state').textContent).toBe('Off');
  });

  it('owner: a picked scanner picture is uploaded and goes with the next save', async () => {
    vi.mocked(pickScannerPicture).mockResolvedValueOnce({
      kind: 'picked',
      file: { uri: 'file:///p.jpg', name: 'upi-scanner.jpg', type: 'image/jpeg' },
    });
    const client = fakeClient({
      cafeQrSettings: async () => ({ ...SETTINGS, showUpi: true, upiId: 'shop@okaxis' }),
      uploadScannerPicture: async () => ({ photoKey: 'menu-photos/s1/abc.jpg' }),
      saveCafeQrSettings: async (input: object) => ({ ...SETTINGS, ...input }),
    });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('qr-settings-scanner-none')).textContent).toBe('None');
    fireEvent.click(screen.getByTestId('qr-settings-scanner-pick'));
    expect(await screen.findByTestId('qr-settings-scanner-image')).toBeTruthy();
    expect(client.uploadScannerPicture).toHaveBeenCalledWith({
      uri: 'file:///p.jpg',
      name: 'upi-scanner.jpg',
      type: 'image/jpeg',
    });
    expect(screen.getByTestId('qr-settings-scanner-new')).toBeTruthy();
    fireEvent.click(screen.getByTestId('qr-settings-save'));
    await waitFor(() => expect(client.saveCafeQrSettings).toHaveBeenCalledTimes(1));
    expect(client.saveCafeQrSettings.mock.calls[0]?.[0]).toMatchObject({
      upiQrPhotoKey: 'menu-photos/s1/abc.jpg',
      upiQrImageUrl: null,
    });
    // Saved: the picture stays, the "new" note goes, Remove takes it off again.
    await waitFor(() => expect(screen.queryByTestId('qr-settings-scanner-new')).toBeNull());
    fireEvent.click(screen.getByTestId('qr-settings-scanner-remove'));
    expect(screen.getByTestId('qr-settings-scanner-none').textContent).toBe('None');
  });

  it('owner: back with changes asks first; without changes it just leaves', async () => {
    const client = fakeClient({ cafeQrSettings: async () => SETTINGS });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    await screen.findByTestId('qr-settings-enabled');
    fireEvent.click(screen.getByTestId('qr-settings-back'));
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('qr-settings-enabled'));
    fireEvent.click(screen.getByTestId('qr-settings-back'));
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('qr-settings-leave').textContent).toContain('Leave without saving?');
    fireEvent.click(screen.getByTestId('qr-settings-leave-cancel'));
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('qr-settings-back'));
    fireEvent.click(screen.getByTestId('qr-settings-leave-confirm'));
    expect(navigation.goBack).toHaveBeenCalledTimes(2);
  });

  it('staff: the same choices to read, the reason, and no way to save', async () => {
    const client = fakeClient({
      shopAccess: STAFF_ACCESS,
      cafeQrSettings: async () => ({ ...SETTINGS, showUpi: true, upiId: 'shop@okaxis' }),
    });
    renderScreen(<CafeQrSettingsScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('qr-settings-read-only')).textContent).toBe(
      'Only the shop owner can change these.',
    );
    expect(screen.queryByTestId('qr-settings-save')).toBeNull();
    expect(screen.getByTestId('qr-settings-enabled-state').textContent).toBe('On');
    expect(screen.getByTestId('qr-settings-timing-line').textContent).toBe(
      'After eating. Guests pay at the counter after eating.',
    );
    expect(screen.getByTestId('qr-settings-show-upi-line').textContent).toBe('shop@okaxis');
    fireEvent.click(screen.getByTestId('qr-settings-enabled'));
    expect(screen.getByTestId('qr-settings-enabled-state').textContent).toBe('On');
    expect(client.saveCafeQrSettings).not.toHaveBeenCalled();
  });
});

describe('Between two counts', () => {
  const COUNTS = [
    { id: 'c3', countedAt: '2026-12-24T10:00:00Z', lines: [] },
    { id: 'c2', countedAt: '2026-12-20T10:00:00Z', lines: [] },
    { id: 'c1', countedAt: '2026-12-10T10:00:00Z', lines: [] },
  ];
  const REPORT = {
    fromCountId: 'c2',
    toCountId: 'c3',
    from: '2026-12-20T10:00:00Z',
    to: '2026-12-24T10:00:00Z',
    lines: [
      {
        productId: 'milk',
        name: 'Toned Milk',
        baseUnit: 'MLT',
        openingCounted: 4200,
        closingCounted: 3900,
        received: 2000,
        recipeEstimate: 1800,
        thrownAway: 200,
        loss: 300,
      },
      {
        productId: 'paneer',
        name: 'Fresh Paneer',
        baseUnit: 'GMS',
        openingCounted: null,
        closingCounted: 900,
        received: 0,
        recipeEstimate: 450,
        thrownAway: 0,
        loss: -50,
      },
    ],
  };

  it('opens on the two latest counts and writes each ingredient in plain words', async () => {
    const client = fakeClient({
      stockCounts: async () => COUNTS,
      stockCountReport: async () => REPORT,
    });
    renderScreen(<CafeCountReportScreen />, { client, state: CAFE });
    expect(plain((await screen.findByTestId('count-report-line-milk-received')).textContent)).toBe(
      '2,000 ml',
    );
    expect(client.stockCountReport).toHaveBeenCalledWith('c2', 'c3');
    expect(plain(screen.getByTestId('count-report-line-milk-used').textContent)).toBe('1,800 ml');
    expect(plain(screen.getByTestId('count-report-line-milk-thrown').textContent)).toBe('200 ml');
    expect(plain(screen.getByTestId('count-report-line-milk-gap').textContent)).toBe('Loss 300 ml');
    expect(plain(screen.getByTestId('count-report-line-paneer-gap').textContent)).toBe(
      'Found extra 50 g',
    );
    expect(plain(screen.getByTestId('count-report-from').textContent)).toContain(
      '20 Dec 2026, 3:30 pm',
    );
    fireEvent.click(await screen.findByTestId('count-report-share'));
    await waitFor(() => expect(shared()).toHaveLength(1));
    expect(shared()[0]?.message).toContain('Sharma Cafe: stock between two counts');
    expect(shared()[0]?.message).toContain('Received 2,000 ml, used 1,800 ml, thrown away 200 ml');
  });

  it('another count can be picked; a pair the server refuses shows its words', async () => {
    const client = fakeClient({
      stockCounts: async () => COUNTS,
      stockCountReport: vi
        .fn()
        .mockResolvedValueOnce(REPORT)
        .mockRejectedValueOnce(refusal('Choose an earlier count first and a later count second'))
        .mockResolvedValue({ ...REPORT, lines: [] }),
    });
    renderScreen(<CafeCountReportScreen />, { client, state: CAFE });
    await screen.findByTestId('count-report-line-milk');
    fireEvent.click(screen.getByTestId('count-report-from-button'));
    fireEvent.click(screen.getByTestId('count-report-pick-option-c3'));
    expect((await screen.findByTestId('count-report-error')).textContent).toBe(
      'Choose an earlier count first and a later count second',
    );
    expect(client.stockCountReport).toHaveBeenLastCalledWith('c3', 'c3');
    expect(screen.queryByTestId('count-report-share')).toBeNull();
    fireEvent.click(screen.getByTestId('count-report-from-button'));
    fireEvent.click(screen.getByTestId('count-report-pick-option-c1'));
    expect((await screen.findByTestId('count-report-nothing')).textContent).toBe(
      'Nothing moved between these counts.',
    );
    expect(client.stockCountReport).toHaveBeenLastCalledWith('c1', 'c3');
  });

  it('needs two counts', async () => {
    const client = fakeClient({ stockCounts: async () => COUNTS.slice(0, 1) });
    renderScreen(<CafeCountReportScreen />, { client, state: CAFE });
    expect((await screen.findByTestId('count-report-need-two')).textContent).toBe(
      'Save two counts to compare them.',
    );
    expect(client.stockCountReport).not.toHaveBeenCalled();
  });

  it('is for the owner and managers; a cashier sees why and nothing is called', async () => {
    const client = fakeClient({ shopAccess: STAFF_ACCESS });
    renderScreen(<CafeCountReportScreen />, { client, state: CAFE });
    expect(await screen.findByTestId('count-report-denied')).toBeTruthy();
    expect(client.stockCounts).not.toHaveBeenCalled();
    expect(client.stockCountReport).not.toHaveBeenCalled();
  });

  it('Count opens it', async () => {
    const client = fakeClient();
    renderScreen(<CafeCountScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('count-report'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeCountReport');
  });
});
