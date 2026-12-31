/**
 * A stand-in for `@react-navigation/native` in screen tests (set up by `jsdom-setup.ts`): every
 * screen's `useNavigation()` gets {@link navigation}, whose calls a test reads, and `useRoute()`
 * gets {@link route}. `resetNavigation()` runs before each test.
 */
import { vi, type Mock } from 'vitest';

export const navigation: Record<'navigate' | 'goBack' | 'replace' | 'popTo' | 'addListener', Mock> =
  {
    navigate: vi.fn(),
    goBack: vi.fn(),
    replace: vi.fn(),
    popTo: vi.fn(),
    addListener: vi.fn(() => () => undefined),
  };

export const route: { params: unknown } = { params: undefined };

export function resetNavigation(): void {
  for (const fn of Object.values(navigation)) fn.mockClear();
  route.params = undefined;
}
