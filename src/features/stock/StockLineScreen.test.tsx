import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { todayIst } from '../../lib/today';
import { memoryDraftStorage } from './draftStore';
import { emptyDraft, emptyLine, type DraftLine, type StockDraft } from './stockDraft';
import { StockEntryScreen } from './StockEntryScreen';
import { gstChoices, StockLineScreen } from './StockLineScreen';

function storedDraft(lines: DraftLine[], more: Partial<StockDraft> = {}) {
  const drafts = memoryDraftStorage();
  const draft: StockDraft = { ...emptyDraft('bill', todayIst()), ...more, lines };
  drafts.files.set('stock-draft-s1', JSON.stringify({ savedAt: Date.now(), draft }));
  return drafts;
}

const BLANK: DraftLine = { ...emptyLine(), key: 'k1' };
const MAGGI: DraftLine = {
  ...emptyLine(),
  key: 'k1',
  name: 'Maggi',
  count: '10',
  cost: '20',
  selling: '25',
  hsn: '1902',
  gstRate: '5',
};

const input = (id: string) => screen.getByTestId(`${id}-input`) as HTMLInputElement;

describe('StockLineScreen', () => {
  beforeEach(() => {
    route.params = { key: 'k1' };
  });

  it('adding: a fixed title, four fields and the GST row; the rest is under More details', async () => {
    renderScreen(<StockLineScreen />, { drafts: storedDraft([BLANK]) });
    expect(await screen.findByTestId('stock-line-name')).toBeTruthy();
    expect(screen.getByText('Add product')).toBeTruthy();
    for (const id of ['count', 'unit', 'cost', 'selling', 'gst'])
      expect(screen.getByTestId(`stock-line-${id}`)).toBeTruthy();
    expect(screen.queryByTestId('stock-line-hsn')).toBeNull();
    expect(screen.queryByTestId('stock-line-mrp')).toBeNull();
    expect(screen.getByTestId('stock-line-unit').textContent).toContain('Pieces');
    expect(screen.queryByTestId('stock-line-remove')).toBeNull();
  });

  it('the title never becomes the product name', async () => {
    renderScreen(<StockLineScreen />, { drafts: storedDraft([MAGGI]) });
    expect(await screen.findByText('Edit product')).toBeTruthy();
    expect(screen.getByTestId('stock-line-remove')).toBeTruthy();
  });

  it('leaving with nothing typed drops the empty line', async () => {
    renderScreen(
      <>
        <StockEntryScreen />
        <StockLineScreen />
      </>,
      { drafts: storedDraft([BLANK]) },
    );
    fireEvent.click(await screen.findByTestId('stock-line-done'));
    expect(navigation.goBack).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('stock-line-0')).toBeNull());
    expect(screen.getByTestId('stock-scan-bill')).toBeTruthy();
  });

  it('a catalog pick fills the line and keeps More details closed', async () => {
    const client = fakeClient({
      suggestProducts: async () => [
        { id: 'p1', name: 'Parle-G Biscuit 250g', companyName: 'Parle', hsn: '1905' },
      ],
      lastInventory: async () => ({ costPrice: 22, sellingPrice: 28, cgst: '2.5', sgst: '2.5' }),
    });
    renderScreen(<StockLineScreen />, { client, drafts: storedDraft([BLANK]) });
    fireEvent.focus(await screen.findByTestId('stock-line-name-input'));
    fireEvent.change(input('stock-line-name'), { target: { value: 'par' } });
    fireEvent.click(await screen.findByTestId('stock-line-suggestion-p1'));
    await waitFor(() => expect(input('stock-line-cost').value).toBe('22'));
    expect(input('stock-line-name').value).toBe('Parle-G Biscuit 250g');
    expect(screen.getByTestId('stock-line-linked')).toBeTruthy();
    expect(screen.queryByTestId('stock-line-hsn')).toBeNull();
    expect(screen.getByTestId('stock-line-more-summary').textContent).toContain('HSN\u00a01905');
  });

  it('a new product opens More details by itself: its HSN is needed', async () => {
    renderScreen(<StockLineScreen />, { drafts: storedDraft([BLANK]) });
    fireEvent.focus(await screen.findByTestId('stock-line-name-input'));
    fireEvent.change(input('stock-line-name'), { target: { value: 'Lux Soap' } });
    expect(screen.queryByTestId('stock-line-hsn')).toBeNull();
    fireEvent.blur(input('stock-line-name'));
    expect(await screen.findByTestId('stock-line-hsn')).toBeTruthy();
    // It does not close under the user's fingers once the HSN is typed.
    fireEvent.change(input('stock-line-hsn'), { target: { value: '3401' } });
    expect(screen.getByTestId('stock-line-hsn')).toBeTruthy();
  });

  it('Done with something missing says what to enter and stays', async () => {
    renderScreen(<StockLineScreen />, { drafts: storedDraft([BLANK]) });
    fireEvent.change(await screen.findByTestId('stock-line-name-input'), {
      target: { value: 'Lux Soap' },
    });
    fireEvent.click(screen.getByTestId('stock-line-done'));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(screen.getByTestId('stock-line-count-error').textContent).toBe('Enter how many came.');
    expect(screen.getByTestId('stock-line-hsn-error').textContent).toBe('Enter the HSN code.');
    expect(screen.getByTestId('stock-line-gst-error').textContent).toContain('GST rate');
    // A message goes as soon as its field is corrected.
    fireEvent.change(input('stock-line-count'), { target: { value: '4' } });
    expect(screen.queryByTestId('stock-line-count-error')).toBeNull();
  });

  it('Save & add next starts the next product without going back to the bill', async () => {
    renderScreen(<StockLineScreen />, { drafts: storedDraft([MAGGI]) });
    fireEvent.click(await screen.findByTestId('stock-line-next'));
    expect(navigation.replace).toHaveBeenCalledWith('StockLine', {
      key: expect.any(String) as string,
    });
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('marks the rates GST lists for the HSN and warns about another rate in one line', async () => {
    expect(gstChoices([5]).find((c) => c.value === '5')?.icon).toBe('check');
    expect(gstChoices([5]).find((c) => c.value === '18')?.icon).toBeUndefined();
    renderScreen(<StockLineScreen />, { drafts: storedDraft([{ ...MAGGI, gstRate: '18' }]) });
    expect((await screen.findByTestId('stock-line-gst-warning')).textContent).toBe(
      'HSN 1902 lists 5%, not 18%. Check the bill.',
    );
    fireEvent.click(screen.getByTestId('stock-line-gst-5'));
    expect(screen.getByTestId('stock-line-gst-listed').textContent).toBe('HSN 1902 lists 5%');
  });

  it("shows the server's amount for the line", async () => {
    const client = fakeClient({
      previewPurchase: async () => ({
        lineSubTotal: 200,
        taxTotal: 10,
        invoiceTotal: 210,
        lines: [{ taxable: 200, tax: 10 }],
      }),
    });
    renderScreen(<StockLineScreen />, { client, drafts: storedDraft([MAGGI]) });
    await waitFor(() =>
      expect(screen.getByTestId('stock-line-amount-value').textContent).toBe('₹\u00a0200.00'),
    );
    expect(screen.getByTestId('stock-line-amount-gst').textContent).toBe('+ GST ₹\u00a010.00');
    expect(client.previewPurchase.mock.calls[0][0].items).toHaveLength(1);
  });

  it("a pharmacy: PTS, PTR and MRP in rows of two, and the shop's required fields say what to enter", async () => {
    const client = fakeClient({
      shopCapabilities: async () => ({ features: {} }),
      shopSchemaFull: async () => ({
        verticalId: 'medical',
        entities: {
          inventory: {
            fields: [
              {
                key: 'batchNo',
                label: 'Batch Number',
                type: 'string',
                required: true,
                storage: 'extension',
              },
              {
                key: 'expiryDate',
                label: 'Expiry Date',
                type: 'date',
                required: true,
                storage: 'extension',
              },
              {
                key: 'companyName',
                label: 'Company Name',
                type: 'string',
                required: true,
                storage: 'core',
              },
            ],
          },
        },
      }),
    });
    renderScreen(<StockLineScreen />, {
      client,
      drafts: storedDraft([{ ...MAGGI, ptr: '23', mrp: '30' }]),
    });
    // Editing a line with required fields empty: More details is open at once.
    expect(await screen.findByTestId('stock-line-field-batchNo')).toBeTruthy();
    expect(screen.getByTestId('stock-line-field-batchNo-label').textContent).toBe('Batch number');
    expect(screen.getByTestId('stock-line-field-batchNo-error').textContent).toBe(
      'Enter the batch number.',
    );
    expect(screen.getByTestId('stock-line-field-expiryDate-error').textContent).toBe(
      'Choose the expiry date.',
    );
    expect(screen.getByTestId('stock-line-company-error').textContent).toBe(
      'Enter the company name.',
    );
  });
});
