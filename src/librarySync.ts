import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { syncVisibility } from './driveVisibility';
import type { SyncKind, SyncRemote, SyncRevision } from './driveClient';

type FolderFamilies = Map<string, string>; // local ID to Drive family
type SyncItem = { id: string; fingerprint: string; upload?: boolean; write: (file: File) => Promise<void> };
type PendingRevision = { id: string; fingerprint: string };
type SyncLink = {
  local_id: string;
  family: string;
  revision: string | null;
  fingerprint: string | null;
  pending: string | null;
  pending_fingerprint: string | null;
};

export type SyncStore = {
  items(kind: SyncKind, folders: FolderFamilies): Promise<SyncItem[]>;
  apply(
    revision: SyncRevision, file: File, replacing: string | undefined, folders: FolderFamilies, hidden: boolean,
    commit: (id: string, fingerprint: string) => Promise<void>,
  ): Promise<string>;
};

export const syncSchema = `
  CREATE TABLE IF NOT EXISTS drive_sync_links (
    account TEXT NOT NULL,
    kind TEXT NOT NULL,
    local_id TEXT NOT NULL,
    family TEXT NOT NULL,
    revision TEXT,
    fingerprint TEXT,
    pending TEXT,
    pending_fingerprint TEXT,
    PRIMARY KEY (account, kind, local_id)
  );
`;

async function withTransfer<T>(operation: (file: File) => Promise<T>) {
  const directory = new Directory(Paths.cache, 'drive-sync-transfer');
  directory.create({ idempotent: true });
  const file = new File(directory, 'transfer.camscan');
  if (file.exists) file.delete();
  try {
    return await operation(file);
  } finally {
    if (file.exists) file.delete();
  }
}

// Revisions are immutable. A remote branch with no live local ancestor is imported as a new copy.
function localAncestor(head: SyncRevision, revisions: Map<string, SyncRevision>, links: Map<string, SyncLink>) {
  const visited = new Set<string>();
  let ancestor: SyncRevision | undefined = head;
  while (ancestor) {
    const link = links.get(ancestor.id);
    if (link) return link;
    if (visited.has(ancestor.id)) throw new Error('Invalid Drive revision cycle');
    visited.add(ancestor.id);
    const parent: SyncRevision | undefined = ancestor.parent ? revisions.get(ancestor.parent) : undefined;
    if (parent && (parent.family !== head.family || parent.kind !== head.kind)) throw new Error('Invalid Drive ancestry');
    ancestor = parent;
  }
}

export async function syncLibrary(db: SQLiteDatabase, store: SyncStore, account: string, remote: SyncRemote) {
  const revisions = new Map((await remote.list()).map((revision) => [revision.id, revision]));
  const folders: FolderFamilies = new Map();
  let { uploaded, downloaded } = await syncVisibility(db, account, remote);

  for (const kind of ['folder', 'document'] as const) {
    const local = new Map((await store.items(kind, folders)).map((item) => [item.id, item]));
    const links = new Map((await db.getAllAsync<SyncLink>(
      'SELECT * FROM drive_sync_links WHERE account = ? AND kind = ?', account, kind,
    )).map((link) => [link.local_id, link]));
    const byRevision = new Map<string, SyncLink>();

    async function save(localId: string, revision: SyncRevision, fingerprint: string | null, pending?: PendingRevision) {
      const link = {
        local_id: localId, family: revision.family, revision: pending ? revision.parent : revision.id,
        fingerprint, pending: pending?.id ?? null, pending_fingerprint: pending?.fingerprint ?? null,
      };
      await db.runAsync(`
        INSERT INTO drive_sync_links (account, kind, local_id, family, revision, fingerprint, pending, pending_fingerprint)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account, kind, local_id) DO UPDATE SET
          family = excluded.family, revision = excluded.revision, fingerprint = excluded.fingerprint,
          pending = excluded.pending, pending_fingerprint = excluded.pending_fingerprint
      `, account, kind, localId, link.family, link.revision, link.fingerprint, link.pending, link.pending_fingerprint);
      return link;
    }

    for (const item of local.values()) {
      if (item.upload === false) continue;
      let link = links.get(item.id);
      if (link?.pending) {
        const committed = revisions.get(link.pending) ?? await remote.find(link.pending);
        if (committed) {
          if (committed.family !== link.family || committed.kind !== kind || committed.parent !== link.revision) {
            throw new Error('Unexpected pending Drive revision');
          }
          revisions.set(committed.id, committed);
          link = await save(item.id, committed, link.pending_fingerprint);
          links.set(item.id, link);
        }
      }

      if (link?.fingerprint !== item.fingerprint) {
        const pending = link?.pending && link.pending_fingerprint === item.fingerprint ? link.pending : undefined;
        const id = pending ?? await remote.allocate();
        const parent = link?.revision ?? null;
        const revision: SyncRevision = { id, parent, family: parent ? link!.family : id, kind };
        await save(item.id, revision, link?.fingerprint ?? null, { id, fingerprint: item.fingerprint });
        await withTransfer(async (file) => {
          await item.write(file);
          await remote.upload(revision, file);
        });
        links.set(item.id, await save(item.id, revision, item.fingerprint));
        revisions.set(id, revision);
        uploaded++;
      }
      if (kind === 'folder') folders.set(item.id, links.get(item.id)!.family);
    }

    if (kind === 'document') {
      // Recover legacy removals by their last known file ID even if Drive's list index is behind.
      const listedParents = new Set([...revisions.values()].map(({ parent }) => parent));
      for (const link of links.values()) {
        if (local.has(link.local_id)) continue;
        const ids = [link.pending, link.revision].filter((id): id is string => id !== null);
        if (ids.some((id) => revisions.has(id) || listedParents.has(id))) continue;
        for (const id of ids) {
          const known = await remote.find(id);
          if (known?.family === link.family && known.kind === 'document') {
            revisions.set(known.id, known);
            break;
          }
        }
      }
    }

    const live = new Set(local.keys());
    const remoteRevisions = [...revisions.values()].filter((revision) => revision.kind === kind);
    const parents = new Set(remoteRevisions.map(({ parent }) => parent));
    const families = new Map<string, { live?: SyncLink }>();
    for (const link of links.values()) {
      if (link.revision) byRevision.set(link.revision, link);
      const pending = link.pending ? revisions.get(link.pending) : undefined;
      if (!live.has(link.local_id) && pending?.family === link.family && pending.parent === link.revision) {
        byRevision.set(pending.id, { ...link, revision: pending.id });
      }
      const family = families.get(link.family) ?? {};
      if (live.has(link.local_id)) family.live = link;
      families.set(link.family, family);
    }

    const heads = remoteRevisions.filter(({ id }) => !parents.has(id)).sort((a, b) => a.id < b.id ? -1 : 1);
    const folderHeads = new Map(heads.map((head) => [head.family, head]));
    for (const head of kind === 'folder' ? folderHeads.values() : heads) {
      const direct = byRevision.get(head.id);
      if (direct && live.has(direct.local_id)) continue;
      const family = families.get(head.family);
      if (kind === 'folder' && family && !family.live) continue;
      const ancestor = kind === 'folder' ? family?.live : localAncestor(head, revisions, byRevision);
      const hidden = kind === 'document' && Boolean((family && !family.live) || (ancestor && !live.has(ancestor.local_id)));
      let saved: SyncLink | undefined;
      const localId = await withTransfer(async (file) => {
        await remote.download(head.id, file);
        return store.apply(head, file, ancestor?.local_id, folders, hidden, async (id, fingerprint) => {
          saved = await save(id, head, fingerprint);
        });
      });
      if (ancestor?.revision) byRevision.delete(ancestor.revision);
      byRevision.set(head.id, saved!);
      live.add(localId);
      if (kind === 'folder') folders.set(localId, head.family);
      downloaded++;
    }
  }

  return { uploaded, downloaded };
}
