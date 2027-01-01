/**
 * Runs before every rendered test: native modules the screens import are replaced with
 * stand-ins (navigation, safe area, camera, haptics, secure store), and the DOM is cleaned up.
 */
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { navigation, resetNavigation, route } from './navigation';

vi.mock('@react-navigation/native', () => ({
  useNavigation: () => navigation,
  useRoute: () => route,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, async () => undefined],
}));
vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
  launchCameraAsync: vi.fn(async () => ({ canceled: true, assets: [] })),
  launchImageLibraryAsync: vi.fn(async () => ({ canceled: true, assets: [] })),
}));
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: vi.fn(async (uri: string) => ({ uri, width: 100, height: 100, base64: 'AAAA' })),
}));
vi.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }));
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => undefined),
  notificationAsync: vi.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

// --- parity: staff (screen tests wait for loads; the default 1 s is too short when every file runs at once) ---
configure({ asyncUtilTimeout: 5000 });
// --- end parity: staff ---

beforeEach(() => resetNavigation());
afterEach(() => cleanup());
