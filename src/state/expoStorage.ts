/**
 * The phone's {@link SecureStorage}: `expo-secure-store` (Android Keystore). Values are readable
 * only while the phone is unlocked and never leave this device (no cloud backup).
 */
import * as SecureStore from 'expo-secure-store';

import type { SecureStorage } from './sessionStore';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const expoSecureStorage: SecureStorage = {
  getItemAsync: (key) => SecureStore.getItemAsync(key, OPTIONS),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, OPTIONS),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, OPTIONS),
};
