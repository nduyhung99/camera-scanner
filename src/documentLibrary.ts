import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { driveFingerprint, type SyncRemote } from './driveClient';
import { visibilitySchema } from './driveVisibility';
import { syncLibrary, syncSchema, type SyncStore } from './librarySync';
import type { OcrEngine } from './documentText';
import {
  InvalidLibraryBackup, readBackupManifest, restoreBackupImage, writeLibraryBackup, type BackupManifest,
} from './libraryBackupFormat';

export const maxDocumentTitleLength = 100;
export const maxFolderNameLength = 60;
export const maxTagNameLength = 32;
export type PageInput = string | { uri: string; baseUri: string };
export type DocumentFolder = { id: string; name: string };
export type DocumentOrganization = { folderId: string | null; tags: string[]; favorite: boolean };

export type StoredDocument = DocumentOrganization & {
  id: string;
  title: string;
  updatedAt: number;
  pages: { name: string; uri: string; baseUri?: string; text?: string; ocrEngine?: OcrEngine }[];
};

export type RemovedDocument = {
  document: StoredDocument;
  state: 'hidden' | 'trash';
  cloud: boolean;
};

type RecordRow = {
  id: string; title: string; pages: string; ocr: string; updated_at: number;
  folder_id?: string | null; tags?: string; favorite?: number;
};

const folderName = 'scanned-documents';
const documentId = /^[a-f0-9]{32}$/;
const pageName = /^[a-f0-9]{32}-\d+\.jpg$/;
const baseName = (name: string) => name.replace(/\.jpg$/, '.base.jpg');
const root = () => new Directory(Paths.document, folderName);
const folder = (id: string) => new Directory(root(), id);

let database: Promise<SQLiteDatabase> | undefined;
let queued = Promise.resolve();

function withLibrary<T>(operation: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const result = queued.then(async () => {
    database ??= initialize().catch((error: unknown) => {
      database = undefined;
      throw error;
    });
    return operation(await database);
  });
  queued = result.then(() => undefined, () => undefined);
  return result;
}

async function initialize() {
  const db = await openDatabaseAsync('camera-scanner.db');
  try {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS document_folders (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        pages TEXT NOT NULL,
        ocr TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL,
        folder_id TEXT REFERENCES document_folders(id) ON DELETE SET NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        favorite INTEGER NOT NULL DEFAULT 0
      );
    `);
    await db.execAsync(syncSchema + visibilitySchema);
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(documents)');
    if (!columns.some(({ name }) => name === 'ocr')) {
      await db.execAsync("ALTER TABLE documents ADD COLUMN ocr TEXT NOT NULL DEFAULT '{}'");
    }
    if (!columns.some(({ name }) => name === 'folder_id')) {
      await db.execAsync('ALTER TABLE documents ADD COLUMN folder_id TEXT REFERENCES document_folders(id) ON DELETE SET NULL');
    }
    if (!columns.some(({ name }) => name === 'tags')) {
      await db.execAsync("ALTER TABLE documents ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'");
    }
    if (!columns.some(({ name }) => name === 'favorite')) {
      await db.execAsync('ALTER TABLE documents ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0');
    }
    root().create({ idempotent: true, intermediates: true });
    await removeOrphanedPhotos(db);
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

async function removeOrphanedPhotos(db: SQLiteDatabase) {
  const rows = await db.getAllAsync<RecordRow>('SELECT * FROM documents');
  const referenced = new Map(rows.map((row) => [row.id, new Set(readPageNames(row).flatMap((name) => [name, baseName(name)]))]));
  for (const entry of root().list()) {
    if (!(entry instanceof Directory) || !documentId.test(entry.name)) continue;
    const pages = referenced.get(entry.name);
    if (!pages) {
      discard(entry);
      continue;
    }
    for (const child of entry.list()) {
      if (child instanceof File && pageName.test(child.name.replace(/\.base\.jpg$/, '.jpg')) &&
        !pages.has(child.name)) discard(child);
    }
  }
}

function discard(entry: File | Directory) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // If the OS could not delete a file now, the next library startup retries.
  }
}

function discardPage(directory: Directory, name: string) {
  discard(new File(directory, name));
  discard(new File(directory, baseName(name)));
}

function readPageNames(row: RecordRow): string[] {
  const names: unknown = JSON.parse(row.pages);
  if (!documentId.test(row.id) || !Array.isArray(names) || !names.length ||
      names.some((name) => typeof name !== 'string' || !pageName.test(name))) {
    throw new Error('Invalid library record');
  }
  return names;
}

function storedDocument(row: RecordRow): StoredDocument {
  const texts: unknown = JSON.parse(row.ocr);
  const ocr = texts && typeof texts === 'object' && !Array.isArray(texts) ? texts as Record<string, unknown> : {};
  const tags: unknown = JSON.parse(row.tags ?? '[]');
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
    folderId: row.folder_id ?? null,
    favorite: row.favorite === 1,
    tags: Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string') : [],
    pages: readPageNames(row).map((name) => {
      const entry = ocr[name];
      const directory = folder(row.id);
      const base = new File(directory, baseName(name));
      const page = { name, uri: new File(directory, name).uri, baseUri: base.exists ? base.uri : undefined };
      if (typeof entry === 'string') return { ...page, text: entry };
      if (!entry || typeof entry !== 'object' || !('text' in entry) || typeof entry.text !== 'string') return page;
      const engine = 'engine' in entry ? entry.engine : undefined;
      return {
        ...page,
        text: entry.text,
        ocrEngine: engine === 'ml-kit' || engine === 'tesseract' || engine === 'vision' ? engine : undefined,
      };
    }),
  };
}

function validatedTitle(input: string) {
  const title = input.trim();
  if (!title || title.length > maxDocumentTitleLength) throw new Error('Invalid document title');
  return title;
}

async function requireDocument(db: SQLiteDatabase, id: string) {
  const row = await db.getFirstAsync<RecordRow>('SELECT * FROM documents WHERE id = ?', id);
  if (!row) throw new Error('Document was removed');
  return storedDocument(row);
}

async function nextId(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ id: string }>('SELECT lower(hex(randomblob(16))) AS id');
  if (!row) throw new Error('Could not create identifier');
  return row.id;
}

async function copyPages(target: Directory, batch: string, sources: PageInput[]) {
  if (!sources.length) throw new Error('A document needs at least one page');
  const files = sources.map((_, index) => new File(target, `${batch}-${index + 1}.jpg`));
  try {
    for (const [index, source] of sources.entries()) {
      const destination = files[index]!;
      await new File(typeof source === 'string' ? source : source.uri).copy(destination);
      if (!destination.size) throw new Error('The image is empty');
      if (typeof source !== 'string' && source.uri !== source.baseUri) {
        const base = new File(target, baseName(destination.name));
        await new File(source.baseUri).copy(base);
        if (!base.size) throw new Error('The original image is empty');
      }
    }
    return files;
  } catch (error) {
    files.forEach(({ name }) => discardPage(target, name));
    throw error;
  }
}

function toRow(id: string, title: string, names: string[], previousPages: StoredDocument['pages'] = []): RecordRow {
  const included = new Set(names);
  const texts = Object.fromEntries(previousPages.filter(({ name, text }) => included.has(name) && text !== undefined)
    .map(({ name, text, ocrEngine }) => [name, ocrEngine ? { text, engine: ocrEngine } : text]));
  return { id, title, pages: JSON.stringify(names), ocr: JSON.stringify(texts), updated_at: Date.now() };
}

async function update(db: SQLiteDatabase, row: RecordRow, { folderId, tags, favorite }: DocumentOrganization) {
  const document = storedDocument({ ...row, folder_id: folderId, tags: JSON.stringify(tags), favorite: Number(favorite) });
  const result = await db.runAsync(
    'UPDATE documents SET title = ?, pages = ?, ocr = ?, updated_at = ? WHERE id = ?',
    row.title, row.pages, row.ocr, row.updated_at, row.id,
  );
  if (!result.changes) throw new Error('Document was removed');
  return document;
}

type VisibilityRow = RecordRow & { device_state: RemovedDocument['state'] | null; cloud_trash: number; linked: number };

function readVisibility(db: SQLiteDatabase, account?: string) {
  return db.getAllAsync<VisibilityRow>(`
    SELECT d.*, v.state AS device_state, COALESCE(c.trashed, 0) AS cloud_trash, l.local_id IS NOT NULL AS linked
    FROM documents d
    LEFT JOIN document_device_visibility v ON v.local_id = d.id
    LEFT JOIN drive_sync_links l ON l.local_id = d.id AND l.kind = 'document' AND l.account = ?
    LEFT JOIN drive_document_visibility c ON c.account = l.account AND c.family = l.family
    ORDER BY d.updated_at DESC, d.id
  `, account ?? null);
}

async function readLibrary(db: SQLiteDatabase, account?: string) {
  const documents: StoredDocument[] = [];
  const removed: RemovedDocument[] = [];
  for (const row of await readVisibility(db, account)) {
    const document = storedDocument(row);
    const state = row.cloud_trash ? 'trash' : row.device_state;
    if (state) removed.push({ document, state, cloud: Boolean(row.cloud_trash) });
    else documents.push(document);
  }
  return { documents, removed };
}

function readFolders(db: SQLiteDatabase) {
  return db.getAllAsync<DocumentFolder>('SELECT id, name FROM document_folders ORDER BY name_key');
}

export function listDocuments() {
  return withLibrary(async (db) => (await readLibrary(db)).documents);
}

export function listLibrary(account?: string) {
  return withLibrary((db) => readLibrary(db, account));
}

export function listDocumentFolders() {
  return withLibrary(readFolders);
}

export function cleanLibraryLabel(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function libraryLabelKey(value: string) {
  return cleanLibraryLabel(value).toLowerCase();
}

export function saveDocumentFolder(input: string, id?: string) {
  return withLibrary(async (db) => {
    const name = cleanLibraryLabel(input);
    if (!name || name.length > maxFolderNameLength) throw new Error('Invalid folder name');
    const key = libraryLabelKey(name);
    if (id) {
      const result = await db.runAsync('UPDATE document_folders SET name = ?, name_key = ? WHERE id = ?', name, key, id);
      if (!result.changes) throw new Error('Folder was removed');
      return { id, name };
    }
    const next = await nextId(db);
    await db.runAsync('INSERT INTO document_folders (id, name, name_key) VALUES (?, ?, ?)', next, name, key);
    return { id: next, name };
  });
}

export function removeDocumentFolder(id: string) {
  return withLibrary(async (db) => {
    await db.runAsync('DELETE FROM document_folders WHERE id = ?', id);
  });
}

export function saveDocumentOrganization(id: string, changes: Partial<DocumentOrganization>) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const { folderId, tags, favorite } = { ...document, ...changes };
    const uniqueTags = new Map<string, string>();
    for (const raw of tags) {
      const tag = cleanLibraryLabel(raw);
      if (!tag || tag.length > maxTagNameLength) throw new Error('Invalid tag name');
      const key = libraryLabelKey(tag);
      if (!uniqueTags.has(key)) uniqueTags.set(key, tag);
    }
    const result = await db.runAsync(
      'UPDATE documents SET folder_id = ?, tags = ?, favorite = ? WHERE id = ?',
      folderId, JSON.stringify([...uniqueTags.values()]), Number(favorite), id,
    );
    if (!result.changes) throw new Error('Document was removed');
    return { ...document, folderId, tags: [...uniqueTags.values()], favorite };
  });
}

export function saveNewDocument(input: string, sources: PageInput[]) {
  return withLibrary(async (db) => {
    const title = validatedTitle(input);
    const id = await nextId(db);
    const target = folder(id);
    target.create();
    try {
      const files = await copyPages(target, id, sources);
      const row = toRow(id, title, files.map((file) => file.name));
      const document = storedDocument(row);
      await db.runAsync('INSERT INTO documents (id, title, pages, updated_at) VALUES (?, ?, ?, ?)',
        row.id, row.title, row.pages, row.updated_at);
      return document;
    } catch (error) {
      discard(target);
      throw error;
    }
  });
}

export function appendDocumentPages(id: string, sources: PageInput[]) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const directory = folder(id);
    const files = await copyPages(directory, await nextId(db), sources);
    try {
      return await update(db, toRow(id, document.title, [
        ...document.pages.map(({ name }) => name), ...files.map((file) => file.name),
      ], document.pages), document);
    } catch (error) {
      files.forEach(({ name }) => discardPage(directory, name));
      throw error;
    }
  });
}

export function replaceDocumentPage(id: string, name: string, source: PageInput) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    if (!document.pages.some((page) => page.name === name)) throw new Error('Page was removed');
    const directory = folder(id);
    const [replacement] = await copyPages(directory, await nextId(db), [source]);
    if (!replacement) throw new Error('Replacement page was not copied');
    const names = document.pages.map((page) => page.name === name ? replacement.name : page.name);
    let updated: StoredDocument;
    try {
      updated = await update(db, toRow(id, document.title, names, document.pages), document);
    } catch (error) {
      discardPage(directory, replacement.name);
      throw error;
    }
    discardPage(directory, name);
    return { document: updated, page: { name: replacement.name, uri: replacement.uri } };
  });
}

export function renameDocument(id: string, input: string) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const title = validatedTitle(input);
    if (title === document.title) return document;
    return update(db, toRow(id, title, document.pages.map(({ name }) => name), document.pages), document);
  });
}

export function moveDocumentPage(id: string, name: string, direction: -1 | 1) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const pages = document.pages.map((page) => page.name);
    const from = pages.indexOf(name);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= pages.length) return document;
    pages.splice(from, 1);
    pages.splice(to, 0, name);
    return update(db, toRow(id, document.title, pages, document.pages), document);
  });
}

export function removeDocumentPage(id: string, name: string) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const remaining = document.pages.filter((page) => page.name !== name);
    if (remaining.length === document.pages.length) return document;
    if (!remaining.length) throw new Error('A document needs at least one page');

    const updated = await update(db, toRow(id, document.title, remaining.map((page) => page.name), remaining), document);
    discardPage(folder(id), name);
    return updated;
  });
}

export function saveDocumentPageText(id: string, name: string, text: string, ocrEngine?: OcrEngine) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    if (!document.pages.some((page) => page.name === name)) throw new Error('Page was removed');
    const pages = document.pages.map((page) => page.name === name ? { ...page, text: text.trim(), ocrEngine } : page);
    return update(db, toRow(id, document.title, pages.map((page) => page.name), pages), document);
  });
}

export function setDocumentsVisibility(
  documentIds: string[], action: 'hide' | 'trash' | 'restore', account?: string,
) {
  return withLibrary((db) => db.withTransactionAsync(async () => {
    for (const id of new Set(documentIds)) {
      await requireDocument(db, id);
      if (action === 'hide') {
        await db.runAsync(`
          INSERT INTO document_device_visibility (local_id, state) VALUES (?, 'hidden')
          ON CONFLICT(local_id) DO UPDATE SET state = excluded.state
        `, id);
        continue;
      }

      const linked = account ? await db.getFirstAsync<{ family: string; trashed: number | null }>(`
        SELECT l.family, v.trashed FROM drive_sync_links l
        LEFT JOIN drive_document_visibility v ON v.account = l.account AND v.family = l.family
        WHERE l.account = ? AND l.kind = 'document' AND l.local_id = ?
      `, account, id) : null;
      if (linked && (action === 'trash' || linked.trashed)) {
        await db.runAsync(`
          INSERT INTO drive_document_visibility (account, family, trashed, dirty) VALUES (?, ?, ?, 1)
          ON CONFLICT(account, family) DO UPDATE SET trashed = excluded.trashed, dirty = 1, event_id = NULL
        `, account!, linked.family, Number(action === 'trash'));
      }
      if (action === 'trash' && !linked) {
        await db.runAsync(`
          INSERT INTO document_device_visibility (local_id, state) VALUES (?, 'trash')
          ON CONFLICT(local_id) DO UPDATE SET state = excluded.state
        `, id);
      } else {
        await db.runAsync('DELETE FROM document_device_visibility WHERE local_id = ?', id);
      }
    }
  }));
}

export function createLibraryBackup(account?: string) {
  return withLibrary(async (db) => {
    const directory = new Directory(Paths.cache, `scan-backup-${await nextId(db)}`);
    const date = new Date().toISOString().replace(/[:.]/g, '-');
    const file = new File(directory, `Camera-Scanner-${date}.camscan`);
    directory.create();
    try {
      await writeLibraryBackup(file, await readFolders(db), (await readLibrary(db, account)).documents);
      return file;
    } catch (error) {
      discard(directory);
      throw error;
    }
  });
}

type ArchivedDocument = BackupManifest['documents'][number];

async function withArchive<T>(file: File, operation: (source: FileHandle, manifest: BackupManifest) => Promise<T>) {
  const source = file.open(FileMode.ReadOnly);
  try {
    return await operation(source, await readBackupManifest(source));
  } finally {
    source.close();
  }
}

function validateArchivedFolder(name: string) {
  const label = cleanLibraryLabel(name);
  if (!label || label.length > maxFolderNameLength) throw new InvalidLibraryBackup('Invalid folder name');
  return label;
}

async function writeArchivedDocument(
  db: SQLiteDatabase, source: FileHandle, archived: ArchivedDocument, id: string, batch: string, folderId: string | null,
  files: File[],
) {
  if (!archived.title.trim() || archived.title.length > maxDocumentTitleLength ||
    archived.tags.some((tag) => !tag.trim() || tag.length > maxTagNameLength)) {
    throw new InvalidLibraryBackup('Invalid document title or tag');
  }
  const directory = folder(id);
  const pages: StoredDocument['pages'] = [];
  for (const [index, page] of archived.pages.entries()) {
    const name = `${batch}-${index + 1}.jpg`;
    const target = new File(directory, name);
    files.push(target);
    await restoreBackupImage(source, target, page.size);
    if (page.baseSize) {
      const base = new File(directory, baseName(name));
      files.push(base);
      await restoreBackupImage(source, base, page.baseSize);
    }
    pages.push({ name, uri: target.uri, text: page.text, ocrEngine: page.ocrEngine });
  }
  const row = {
    ...toRow(id, archived.title, pages.map(({ name }) => name), pages),
    updated_at: archived.updatedAt, folder_id: folderId, tags: JSON.stringify(archived.tags),
    favorite: Number(archived.favorite),
  };
  await db.runAsync(`
    INSERT INTO documents (id, title, pages, ocr, updated_at, folder_id, tags, favorite) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, pages = excluded.pages, ocr = excluded.ocr,
      updated_at = excluded.updated_at, folder_id = excluded.folder_id, tags = excluded.tags, favorite = excluded.favorite
  `, row.id, row.title, row.pages, row.ocr, row.updated_at, row.folder_id, row.tags, row.favorite);
  return storedDocument(row);
}

export function restoreLibraryBackup(file: File) {
  return withLibrary(async (db) => {
    // Android document providers may return a stream that cannot seek or report its size.
    const localCopy = file.uri.startsWith('content://')
      ? new File(Paths.cache, `scan-restore-${await nextId(db)}.camscan`)
      : undefined;
    const created: Directory[] = [];
    try {
      if (localCopy) await file.copy(localCopy);
      return await withArchive(localCopy ?? file, async (source, manifest) => {
        try {
          await db.withTransactionAsync(async () => {
            const folderIds = new Map<string, string>();
            for (const archived of manifest.folders) {
              const name = validateArchivedFolder(archived.name);
              const key = libraryLabelKey(name);
              const existing = await db.getFirstAsync<{ id: string }>(
                'SELECT id FROM document_folders WHERE name_key = ?', key,
              );
              const id = existing?.id ?? await nextId(db);
              if (!existing) {
                await db.runAsync('INSERT INTO document_folders (id, name, name_key) VALUES (?, ?, ?)', id, name, key);
              }
              folderIds.set(archived.id, id);
            }
            for (const archived of manifest.documents) {
              const id = await nextId(db);
              const directory = folder(id);
              directory.create();
              created.push(directory);
              await writeArchivedDocument(db, source, archived, id, id,
                archived.folderId === null ? null : folderIds.get(archived.folderId)!, []);
            }
          });
          return manifest.documents.length;
        } catch (error) {
          created.forEach(discard);
          throw error;
        }
      });
    } finally {
      if (localCopy) discard(localCopy);
    }
  });
}

function documentFingerprint(document: StoredDocument, remoteFolderId: string | null) {
  const { title, updatedAt, tags, favorite, pages } = document;
  return driveFingerprint({ title, updatedAt, tags, favorite, remoteFolderId, pages });
}

async function uniqueSyncedFolderName(db: SQLiteDatabase, name: string, id: string) {
  let candidate = name;
  for (let copy = 2; await db.getFirstAsync(
    'SELECT id FROM document_folders WHERE name_key = ? AND id <> ?', libraryLabelKey(candidate), id,
  ); copy++) {
    const suffix = ` (${copy})`;
    const prefix = name.slice(0, maxFolderNameLength - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
    candidate = prefix + suffix;
  }
  return candidate;
}

export function syncDocumentLibrary(accountId: string, remote: SyncRemote) {
  return withLibrary((db) => {
    const store: SyncStore = {
      async items(kind, folders) {
        const savedFolders = await readFolders(db);
        if (kind === 'folder') {
          return Promise.all(savedFolders.map(async ({ id, name }) => ({
            id, fingerprint: await driveFingerprint(name),
            write: (file: File) => writeLibraryBackup(file, [{ id, name }], []),
          })));
        }
        const rows = await readVisibility(db, accountId);
        return Promise.all(rows.map(async (row) => {
          const document = storedDocument(row);
          const localFolder = savedFolders.find(({ id }) => id === document.folderId);
          const remoteFolder = localFolder ? { id: folders.get(localFolder.id)!, name: localFolder.name } : undefined;
          return {
            id: document.id, fingerprint: await documentFingerprint(document, remoteFolder?.id ?? null),
            upload: row.device_state !== 'trash' && Boolean(row.linked || !row.device_state),
            write: (file: File) => writeLibraryBackup(file, remoteFolder ? [remoteFolder] : [],
              [{ ...document, folderId: remoteFolder?.id ?? null }]),
          };
        }));
      },
      async apply(revision, file, replacing, folders, hidden, commit) {
        const id = replacing ?? await nextId(db);
        return withArchive(file, async (source, manifest) => {
          if (revision.kind === 'folder') {
            const archived = manifest.folders[0];
            if (!archived || manifest.folders.length !== 1 || manifest.documents.length) {
              throw new InvalidLibraryBackup('Invalid Drive folder archive');
            }
            const name = await uniqueSyncedFolderName(db, validateArchivedFolder(archived.name), id);
            const fingerprint = await driveFingerprint(name);
            await db.withTransactionAsync(async () => {
              await db.runAsync(`
                INSERT INTO document_folders (id, name, name_key) VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET name = excluded.name, name_key = excluded.name_key
              `, id, name, libraryLabelKey(name));
              await commit(id, fingerprint);
            });
            return id;
          }

          const archived = manifest.documents[0];
          if (!archived || manifest.documents.length !== 1) throw new InvalidLibraryBackup('Invalid Drive document archive');
          const localFolder = [...folders].find(([, family]) => family === archived.folderId)?.[0] ?? null;
          const previousRow = replacing ? await db.getFirstAsync<RecordRow>('SELECT * FROM documents WHERE id = ?', replacing) : null;
          const previous = previousRow ? storedDocument(previousRow) : undefined;
          const batch = replacing ? await nextId(db) : id;
          const directory = folder(id);
          const created: File[] = [];
          if (!previous) {
            discard(directory);
            directory.create();
          }
          try {
            await db.withTransactionAsync(async () => {
              const document = await writeArchivedDocument(db, source, archived, id, batch, localFolder, created);
              await commit(id, await documentFingerprint(document, localFolder ? archived.folderId : null));
              if (hidden) {
                await db.runAsync("INSERT OR IGNORE INTO document_device_visibility (local_id, state) VALUES (?, 'hidden')", id);
              }
            });
          } catch (error) {
            if (previous) created.forEach(discard);
            else discard(directory);
            throw error;
          }
          previous?.pages.forEach(({ name }) => discardPage(directory, name));
          return id;
        });
      },
    };

    return syncLibrary(db, store, accountId, remote);
  });
}
