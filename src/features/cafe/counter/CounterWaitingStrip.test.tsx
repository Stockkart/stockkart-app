/** Parity: cafe (pieces). The counter's "Paid, waiting for food" strip. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CafeCounterWaiting } from '../../../api/cafeOrderContracts';
import { NotReachable, ServerRefusal } from '../../../api/transport';
import { hostOf } from '../../../../test-support/cafe-order-host';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { CounterWaitingStrip } from './CounterWaitingStrip';

const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const TOKEN: CafeCounterWaiting = {
  purchaseId: 'p1',
  tokenNo: '14',
  customerName: null,
  grandTotal: 45,
  paymentMethod: 'CASH',
  paidAt: '2026-12-31T05:35:00Z',
  itemCount: 3,
  takeAway: true,
};
const NAMED: CafeCounterWaiting = {
  ...TOKEN,
  purchaseId: 'p2',
  tokenNo: null,
  customerName: 'Meena',
  takeAway: false,
  itemCount: 1,
};

describe('CounterWaitingStrip', () => {
  it('draws nothing when nothing waits', async () => {
    const client = fakeClient();
    renderScreen(<CounterWaitingStrip />, { client, bill: false });
    await waitFor(() => expect(client.counterWaiting).toHaveBeenCalled());
    expect(screen.queryByTestId('counter-waiting')).toBeNull();
  });

  it('lists the paid bills with their token or name, the badge and the line', async () => {
    const client = fakeClient({ counterWaiting: async () => [TOKEN, NAMED] });
    renderScreen(<CounterWaitingStrip />, { client, bill: false });
    expect(plain((await screen.findByTestId('counter-waiting-title')).textContent)).toBe(
      'Paid, waiting for food · 2',
    );
    expect(screen.getByTestId('counter-waiting-name-p1').textContent).toBe('Token 14');
    expect(screen.getByTestId('counter-waiting-takeaway-p1').textContent).toBe('Take away');
    expect(plain(screen.getByTestId('counter-waiting-line-p1').textContent)).toBe(
      '₹ 45 · Cash · 11:05 am · 3 items',
    );
    expect(screen.getByTestId('counter-waiting-name-p2').textContent).toBe('Meena');
    expect(screen.queryByTestId('counter-waiting-takeaway-p2')).toBeNull();
  });

  it('Served marks the bill, reads again and offers Undo', async () => {
    let waiting = [TOKEN, NAMED];
    const client = fakeClient({
      counterWaiting: async () => waiting,
      setCounterServed: async (_id: string, served: boolean) => {
        waiting = served ? [NAMED] : [TOKEN, NAMED];
      },
    });
    renderScreen(<CounterWaitingStrip />, { client, bill: false });
    fireEvent.click(await screen.findByTestId('counter-waiting-served-p1'));
    await waitFor(() => expect(client.setCounterServed).toHaveBeenCalledWith('p1', true));
    await waitFor(() => expect(screen.queryByTestId('counter-waiting-row-p1')).toBeNull());
    expect(screen.getByTestId('counter-waiting-done').textContent).toContain('Token 14 served');
    fireEvent.click(screen.getByTestId('counter-waiting-undo'));
    await waitFor(() => expect(client.setCounterServed).toHaveBeenLastCalledWith('p1', false));
    await waitFor(() => expect(screen.getByTestId('counter-waiting-row-p1')).toBeTruthy());
    expect(screen.queryByTestId('counter-waiting-done')).toBeNull();
  });

  it('the last bill served: the strip stays for its Undo', async () => {
    let waiting = [TOKEN];
    const client = fakeClient({
      counterWaiting: async () => waiting,
      setCounterServed: async () => {
        waiting = [];
      },
    });
    renderScreen(<CounterWaitingStrip />, { client, bill: false });
    fireEvent.click(await screen.findByTestId('counter-waiting-served-p1'));
    await waitFor(() => expect(screen.getByTestId('counter-waiting-undo')).toBeTruthy());
    expect(screen.queryByTestId('counter-waiting-title')).toBeNull();
  });

  it('a refusal is shown word for word; no answer says "Not marked"', async () => {
    const answers: unknown[] = [
      new ServerRefusal(400, "This bill is a table's. Mark it served on Dine In."),
      new NotReachable('TIMEOUT'),
    ];
    const client = fakeClient({
      counterWaiting: async () => [TOKEN],
      setCounterServed: async () => {
        throw answers.shift();
      },
    });
    renderScreen(<CounterWaitingStrip />, { client, bill: false });
    fireEvent.click(await screen.findByTestId('counter-waiting-served-p1'));
    await waitFor(() =>
      expect(screen.getByTestId('counter-waiting-error').textContent).toBe(
        "This bill is a table's. Mark it served on Dine In.",
      ),
    );
    fireEvent.click(screen.getByTestId('counter-waiting-served-p1'));
    await waitFor(() =>
      expect(screen.getByTestId('counter-waiting-error').textContent).toBe(
        'Not marked. Try again.',
      ),
    );
  });

  it('a server without the list (404): nothing drawn, nobody signed out, not asked again', async () => {
    const client = fakeClient({
      counterWaiting: async () => {
        throw new ServerRefusal(404, 'Not Found');
      },
    });
    const host = hostOf(1, (key) => <CounterWaitingStrip refreshKey={key} />);
    const view = renderScreen(host.ui, { client, bill: false });
    await waitFor(() => expect(client.counterWaiting).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(screen.queryByTestId('counter-waiting')).toBeNull();
    expect(view.session.sessionEnded).not.toHaveBeenCalled();
    host.set(2);
    await act(async () => undefined);
    expect(client.counterWaiting).toHaveBeenCalledTimes(1);
  });

  it('the framework’s own 404 page (not the API envelope) is "not there" too', async () => {
    const client = fakeClient({
      counterWaiting: async () => {
        throw new NotReachable('BAD_ANSWER', 404);
      },
    });
    const host = hostOf(1, (key) => <CounterWaitingStrip refreshKey={key} />);
    renderScreen(host.ui, { client, bill: false });
    await waitFor(() => expect(client.counterWaiting).toHaveBeenCalledTimes(1));
    host.set(2);
    await act(async () => undefined);
    expect(client.counterWaiting).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('counter-waiting')).toBeNull();
  });

  it('no network keeps the last list and asks again', async () => {
    let fail = false;
    const client = fakeClient({
      counterWaiting: async () => {
        if (fail) throw new NotReachable('CONNECTION');
        return [TOKEN];
      },
    });
    const host = hostOf(1, (key) => <CounterWaitingStrip refreshKey={key} />);
    renderScreen(host.ui, { client, bill: false });
    await screen.findByTestId('counter-waiting-row-p1');
    fail = true;
    host.set(2);
    await act(async () => undefined);
    expect(screen.getByTestId('counter-waiting-row-p1')).toBeTruthy();
    fail = false;
    host.set(3);
    await waitFor(() => expect(client.counterWaiting.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

  it('reads again when refreshKey changes', async () => {
    const client = fakeClient({ counterWaiting: async () => [TOKEN] });
    const host = hostOf(1, (key) => <CounterWaitingStrip refreshKey={key} />);
    renderScreen(host.ui, { client, bill: false });
    await screen.findByTestId('counter-waiting-row-p1');
    const before = client.counterWaiting.mock.calls.length;
    host.set(2);
    await waitFor(() => expect(client.counterWaiting.mock.calls.length).toBe(before + 1));
  });
});
