import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { tabStorage } from './session';
import type { StoragePort } from './session';

// Short secrets and unconfirmed customer forms only. No password is persisted.
export const privateStorage: StoragePort = Platform.OS === 'web' ? tabStorage : {
  get: key => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: key => SecureStore.deleteItemAsync(key),
};
