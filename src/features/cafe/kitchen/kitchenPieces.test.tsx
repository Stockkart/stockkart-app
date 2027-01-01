/** Parity: cafe (pieces). A bill's kitchen tickets with the stamped reprint, and a line's note. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CartLine, CartResponse } from '../../../api/contracts';
import type { KotTicket } from '../../../api/cafeContracts';
import { ServerRefusal } from '../../../api/transport';
import { hostOf } from '../../../../test-support/cafe-order-host';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { KitchenTicketsSheet } from './KitchenTicketsSheet';
import { cleanNote } from './lineNote';
import { LineNoteSheet } from './LineNoteSheet';

const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const TICKETS: KotTicket[] = [
  {
    kotId: 'k2',
    purchaseId: 'p1',
    kotNo: 15,
    department: 'KITCHEN',
    kind: 'CANCEL',
    createdAt: '2026-12-31T14:00:00Z',
    lines: [{ lineId: 'a', name: 'Masala Chai', quantity: 1 }],
  },
  {
    kotId: 'k1',
    purchaseId: 'p1',
    kotNo: 14,
    department: 'KITCHEN',
    kind: 'ISSUE',
    createdAt: '2026-12-31T13:51:00Z',
    reprintCount: 2,
    lines: [{ lineId: 'a', name: 'Masala Chai', quantity: 2 }],
  },
];

describe('KitchenTicketsSheet', () => {
  it('lists the bill’s tickets newest first, with the cancel mark and the reprint count', async () => {
    const client = fakeClient({ billKots: async () => TICKETS });
    renderScreen(<KitchenTicketsSheet purchaseId="p1" visible onClose={vi.fn()} />, {
      client,
      bill: false,
    });
    expect(plain((await screen.findByTestId('tickets-title-k1')).textContent)).toBe(
      'KOT 14 · Kitchen',
    );
    expect(client.billKots).toHaveBeenCalledWith('p1');
    expect(plain(screen.getByTestId('tickets-line-k1').textContent)).toBe(
      '7:21 pm · printed again ×2',
    );
    expect(screen.getByTestId('tickets-cancel-k2').textContent).toBe('Cancel ticket');
    expect(screen.queryByTestId('tickets-cancel-k1')).toBeNull();
    const rows = screen
      .getAllByTestId(/^tickets-row-/)
      .map((row) => row.getAttribute('data-testid'));
    expect(rows).toEqual(['tickets-row-k2', 'tickets-row-k1']);
  });

  it('Print again is the STAMPED reprint with a new key per press, never the plain document', async () => {
    const client = fakeClient({ billKots: async () => TICKETS });
    const { services } = renderScreen(
      <KitchenTicketsSheet purchaseId="p1" visible onClose={vi.fn()} />,
      { client, bill: false },
    );
    fireEvent.click(await screen.findByTestId('tickets-reprint-k1'));
    await waitFor(() => expect(services.invoices.share).toHaveBeenCalledTimes(1));
    expect(services.invoices.share).toHaveBeenCalledWith(
      { url: 'https://api.test/cafe/kots/k1/reprint', headers: {}, method: 'POST' },
      '14-KITCHEN-reprint',
      'KOT',
    );
    expect(client.kotPdf).not.toHaveBeenCalled();
    await waitFor(() => expect(client.billKots).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId('tickets-reprint-k1'));
    await waitFor(() => expect(client.kotReprintPdf).toHaveBeenCalledTimes(2));
    const keys = client.kotReprintPdf.mock.calls.map((call) => call[1]);
    expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('one reprint in flight: a second press waits', async () => {
    const client = fakeClient({ billKots: async () => TICKETS });
    let release: () => void = () => undefined;
    const share = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    renderScreen(<KitchenTicketsSheet purchaseId="p1" visible onClose={vi.fn()} />, {
      client,
      bill: false,
      services: { invoices: { share, shareFile: vi.fn(), sharePdf: vi.fn(), clear: vi.fn() } },
    });
    fireEvent.click(await screen.findByTestId('tickets-reprint-k1'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect((screen.getByTestId('tickets-reprint-k2') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('tickets-reprint-k1'));
    expect(share).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() =>
      expect((screen.getByTestId('tickets-reprint-k2') as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('a reprint that fails says so under its ticket', async () => {
    const client = fakeClient({ billKots: async () => TICKETS });
    const share = vi.fn(async () => {
      throw new Error('network');
    });
    renderScreen(<KitchenTicketsSheet purchaseId="p1" visible onClose={vi.fn()} />, {
      client,
      bill: false,
      services: { invoices: { share, shareFile: vi.fn(), sharePdf: vi.fn(), clear: vi.fn() } },
    });
    fireEvent.click(await screen.findByTestId('tickets-reprint-k1'));
    await waitFor(() =>
      expect(screen.getByTestId('tickets-failed-k1').textContent).toBe(
        "Couldn't reprint this ticket. Try again.",
      ),
    );
  });

  it('nothing sent yet, a hidden sheet, and a bill without an id', async () => {
    const client = fakeClient();
    const host = hostOf<{ purchaseId: string | null; visible: boolean }>(
      { purchaseId: 'p1', visible: true },
      (props) => <KitchenTicketsSheet {...props} onClose={vi.fn()} />,
    );
    renderScreen(host.ui, { client, bill: false });
    expect((await screen.findByTestId('tickets-empty')).textContent).toBe(
      'Nothing was sent to the kitchen from this bill yet.',
    );
    host.set({ purchaseId: 'p1', visible: false });
    expect(screen.queryByTestId('tickets-empty')).toBeNull();
    host.set({ purchaseId: null, visible: true });
    expect(screen.queryByTestId('tickets-panel')).toBeNull();
  });
});

const LINE: CartLine = {
  sellableRef: 'menu:chai',
  lineRef: 'l1',
  name: 'Masala Chai',
  quantity: 2,
  maximumRetailPrice: 30,
  priceToRetail: 30,
  totalAmount: 60,
  note: 'less sugar',
};
const BILL = { purchaseId: 'p1', items: [] } as unknown as CartResponse;

describe('LineNoteSheet', () => {
  it('is hidden without a line', () => {
    renderScreen(
      <LineNoteSheet purchaseId="p1" line={null} onSaved={vi.fn()} onClose={vi.fn()} />,
      { bill: false },
    );
    expect(screen.queryByTestId('line-note-text-input')).toBeNull();
  });

  it('starts with the line’s note and saves the new one by line ref', async () => {
    const client = fakeClient({ setLineNote: async () => BILL });
    const onSaved = vi.fn();
    renderScreen(
      <LineNoteSheet purchaseId="p1" line={LINE} onSaved={onSaved} onClose={vi.fn()} />,
      { client, bill: false },
    );
    expect(screen.getByTestId('line-note-item').textContent).toBe('Masala Chai');
    const input = screen.getByTestId('line-note-text-input') as HTMLInputElement;
    expect(input.value).toBe('less sugar');
    expect(input.maxLength).toBe(120);
    fireEvent.change(input, { target: { value: '  no sugar, extra hot ' } });
    fireEvent.click(screen.getByTestId('line-note-save'));
    await waitFor(() =>
      expect(client.setLineNote).toHaveBeenCalledWith('p1', {
        sellableRef: 'menu:chai',
        lineRef: 'l1',
        note: 'no sugar, extra hot',
      }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(BILL));
  });

  it('Remove note sends an empty note; a line without a note has no Remove', async () => {
    const client = fakeClient({ setLineNote: async () => BILL });
    const host = hostOf<CartLine>(LINE, (line) => (
      <LineNoteSheet purchaseId="p1" line={line} onSaved={vi.fn()} onClose={vi.fn()} />
    ));
    renderScreen(host.ui, { client, bill: false });
    fireEvent.click(screen.getByTestId('line-note-remove'));
    await waitFor(() =>
      expect(client.setLineNote).toHaveBeenCalledWith('p1', {
        sellableRef: 'menu:chai',
        lineRef: 'l1',
        note: '',
      }),
    );
    host.set({ ...LINE, lineRef: 'l2', note: null });
    expect(screen.queryByTestId('line-note-remove')).toBeNull();
    expect((screen.getByTestId('line-note-text-input') as HTMLInputElement).value).toBe('');
  });

  it('the server’s refusal for a line already with the kitchen is shown word for word', async () => {
    const client = fakeClient({
      setLineNote: async () => {
        throw new ServerRefusal(
          400,
          'Masala Chai is already with the kitchen. Tell them, or add another one with the note.',
        );
      },
    });
    const onSaved = vi.fn();
    renderScreen(
      <LineNoteSheet purchaseId="p1" line={LINE} onSaved={onSaved} onClose={vi.fn()} />,
      { client, bill: false },
    );
    fireEvent.click(screen.getByTestId('line-note-save'));
    await waitFor(() =>
      expect(screen.getByTestId('line-note-error').textContent).toContain(
        'Masala Chai is already with the kitchen.',
      ),
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('a note is cleaned like the server cleans it', () => {
    expect(cleanNote('  less\tsugar\n ')).toBe('less sugar');
    expect(cleanNote('x'.repeat(130))).toHaveLength(120);
  });
});
