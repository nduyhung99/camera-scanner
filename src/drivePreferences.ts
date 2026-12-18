import preferencesStore from 'expo-sqlite/kv-store';

import type { DriveAccount } from './driveClient';

export type DriveConnection = { account: DriveAccount; connected: boolean; lastSyncByAccount: Record<string, number> };
type SavedConnection = Omit<DriveConnection, 'lastSyncByAccount'> & {
  lastSync?: number;
  lastSyncByAccount?: DriveConnection['lastSyncByAccount'];
};
const preferenceKey = 'camera-scanner-drive-connection';

export async function readDriveConnection(): Promise<DriveConnection | undefined> {
  const value = await preferencesStore.getItemAsync(preferenceKey);
  if (!value) return undefined;
  const { account, connected, lastSync, lastSyncByAccount } = JSON.parse(value) as SavedConnection;
  return { account, connected, lastSyncByAccount: lastSyncByAccount ?? (lastSync ? { [account.id]: lastSync } : {}) };
}

export function saveDriveConnection(connection: DriveConnection) {
  return preferencesStore.setItemAsync(preferenceKey, JSON.stringify(connection));
}
