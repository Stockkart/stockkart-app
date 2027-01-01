/** Parity: cafe (pieces). The new-order sound: ids not counts, the stored choice, the switch. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { hostOf } from '../../../../test-support/cafe-order-host';
import { renderScreen } from '../../../../test-support/screen-harness';
import { NewOrderSoundToggle } from './NewOrderSoundToggle';
import type { OrderSound } from './orderSound';
import { useNewOrderSound } from './useNewOrderSound';

function fakeSound(on = false) {
  let stored = on;
  return {
    play: vi.fn<() => void>(),
    isOn: vi.fn(async () => stored),
    setOn: vi.fn(async (next: boolean) => {
      stored = next;
    }),
  } satisfies OrderSound;
}

function Board({ ids }: { ids: readonly string[] | undefined }) {
  const { soundOn, setSoundOn } = useNewOrderSound(ids);
  return <NewOrderSoundToggle soundOn={soundOn} onChange={setSoundOn} />;
}

const label = () => screen.getByTestId('new-order-sound').textContent;

describe('useNewOrderSound', () => {
  it('is off until switched on; switching on stores the choice and plays once', async () => {
    const orderSound = fakeSound();
    renderScreen(<Board ids={['a']} />, { bill: false, services: { orderSound } });
    await act(async () => undefined);
    expect(label()).toBe('New order sound: Off');
    fireEvent.click(screen.getByTestId('new-order-sound'));
    expect(label()).toBe('New order sound: On');
    expect(orderSound.setOn).toHaveBeenCalledWith(true);
    expect(orderSound.play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('new-order-sound'));
    expect(label()).toBe('New order sound: Off');
    expect(orderSound.setOn).toHaveBeenLastCalledWith(false);
    expect(orderSound.play).toHaveBeenCalledTimes(1);
  });

  it('comes back on from the stored choice, and plays for an id that was not waiting', async () => {
    const orderSound = fakeSound(true);
    const host = hostOf<readonly string[] | undefined>(undefined, (ids) => <Board ids={ids} />);
    renderScreen(host.ui, { bill: false, services: { orderSound } });
    await waitFor(() => expect(label()).toBe('New order sound: On'));
    // The first read: orders already there make no sound.
    host.set(['a', 'b']);
    expect(orderSound.play).not.toHaveBeenCalled();
    // The same ids in a new array: nothing.
    host.set(['a', 'b']);
    expect(orderSound.play).not.toHaveBeenCalled();
    // A session closed (a and b gone) in the read that brings c: the count fell, c is new.
    host.set(['c']);
    expect(orderSound.play).toHaveBeenCalledTimes(1);
    // An order leaving is not news.
    host.set([]);
    expect(orderSound.play).toHaveBeenCalledTimes(1);
  });

  it('stays silent while off, and without a sound in the services', async () => {
    const orderSound = fakeSound(false);
    const host = hostOf<readonly string[]>(['a'], (ids) => <Board ids={ids} />);
    const view = renderScreen(host.ui, { bill: false, services: { orderSound } });
    await act(async () => undefined);
    host.set(['a', 'b']);
    expect(orderSound.play).not.toHaveBeenCalled();
    view.unmount();
    renderScreen(<Board ids={['a']} />, { bill: false });
    await act(async () => undefined);
    expect(label()).toBe('New order sound: Off');
  });
});
