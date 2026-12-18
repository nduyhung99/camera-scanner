import type { SQLiteDatabase } from 'expo-sqlite';

export type DriveVisibilityEvent = { id: string; family: string; version: number; trashed: boolean };
export type VisibilityRemote = {
  listVisibility(): Promise<DriveVisibilityEvent[]>;
  findVisibility(id: string): Promise<DriveVisibilityEvent | null>;
  uploadVisibility(event: DriveVisibilityEvent): Promise<void>;
  allocate(): Promise<string>;
};

export const visibilitySchema = `
  CREATE TABLE IF NOT EXISTS document_device_visibility (
    local_id TEXT PRIMARY KEY NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK (state IN ('hidden', 'trash'))
  );
  CREATE TABLE IF NOT EXISTS drive_document_visibility (
    account TEXT NOT NULL,
    family TEXT NOT NULL,
    trashed INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 0,
    event_id TEXT,
    dirty INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (account, family)
  );
`;

type VisibilityRow = {
  family: string; version: number; trashed: number; event_id: string | null; dirty: number;
};

function compare(a: DriveVisibilityEvent, b: DriveVisibilityEvent) {
  return a.version - b.version || Number(a.trashed) - Number(b.trashed) || Number(a.id > b.id) - Number(a.id < b.id);
}

export async function syncVisibility(db: SQLiteDatabase, account: string, remote: VisibilityRemote) {
  const events = await remote.listVisibility();
  const byId = new Map(events.map((event) => [event.id, event]));
  const latest = new Map<string, DriveVisibilityEvent>();
  for (const event of events) {
    const previous = latest.get(event.family);
    if (!previous || compare(event, previous) > 0) latest.set(event.family, event);
  }
  const rows = await db.getAllAsync<VisibilityRow>('SELECT * FROM drive_document_visibility WHERE account = ?', account);
  const local = new Map(rows.map((row) => [row.family, row]));
  let uploaded = 0;
  let downloaded = 0;

  async function save(event: DriveVisibilityEvent, dirty: boolean) {
    await db.runAsync(`
      INSERT INTO drive_document_visibility (account, family, version, trashed, event_id, dirty)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(account, family) DO UPDATE SET
        version = excluded.version, trashed = excluded.trashed, event_id = excluded.event_id, dirty = excluded.dirty
    `, account, event.family, event.version, Number(event.trashed), event.id, Number(dirty));
  }

  for (const row of rows) {
    if (!row.dirty) continue;
    const cloud = latest.get(row.family);
    const sent = row.event_id ? byId.get(row.event_id) ?? await remote.findVisibility(row.event_id) : undefined;
    if (sent) {
      // The previous request succeeded on Drive. Honor any subsequent change made on another device.
      if (sent.family !== row.family || sent.version !== row.version || sent.trashed !== Boolean(row.trashed)) {
        throw new Error('Unexpected pending Drive visibility event');
      }
      const winner = cloud && compare(cloud, sent) > 0 ? cloud : sent;
      await save(winner, false);
      latest.delete(row.family);
      if (winner.trashed !== Boolean(row.trashed)) downloaded++;
      continue;
    }
    const retryId = row.event_id && row.version > (cloud?.version ?? 0) ? row.event_id : undefined;
    const event: DriveVisibilityEvent = {
      id: retryId ?? await remote.allocate(), family: row.family, trashed: Boolean(row.trashed),
      version: retryId ? row.version : Math.max(row.version, cloud?.version ?? 0) + 1,
    };
    await save(event, true);
    await remote.uploadVisibility(event);
    await save(event, false);
    latest.delete(row.family);
    uploaded++;
  }

  for (const event of latest.values()) {
    const row = local.get(event.family);
    if (row?.event_id && compare(event, {
      id: row.event_id, version: row.version, family: row.family, trashed: Boolean(row.trashed),
    }) <= 0) continue;
    await save(event, false);
    if (event.trashed !== Boolean(row?.trashed)) downloaded++;
  }
  return { uploaded, downloaded };
}
