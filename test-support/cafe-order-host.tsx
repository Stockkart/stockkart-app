/**
 * Parity: cafe (order pieces). A host for a piece whose props change during a test: the harness's
 * `rerender` replaces the providers too, so the test changes the host's value instead.
 */
import { act } from '@testing-library/react';
import { useState, type ReactElement } from 'react';

export function hostOf<T>(initial: T, draw: (value: T) => ReactElement) {
  let update: (value: T) => void = () => undefined;
  function Host() {
    const [value, setValue] = useState(initial);
    update = setValue;
    return draw(value);
  }
  return {
    ui: <Host />,
    /** Draws the piece again with `value`. */
    set: (value: T) => act(() => update(value)),
  };
}
