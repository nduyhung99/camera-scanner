import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import type { OcrEngine } from './documentText';

export const maxDocumentTitleLength = 100;

export type StoredDocument = {
  id: string;
  title: string;
  updatedAt: number;
  pages: { name: string; uri: string; text?: string; ocrEngine?: OcrEngine }[];
};

type RecordRow = { id: string; title: string; pages: string; ocr: string; updated_at: number };

const folderName = 'scanned-documents';
const documentId = /^[a-f0-9]{32}$/;
const pageName = /^[a-f0-9]{32}-\d+\.jpg$/;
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
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        pages TEXT NOT NULL,
        ocr TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );
    `);
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(documents)');
    if (!columns.some(({ name }) => name === 'ocr')) {
      await db.execAsync("ALTER TABLE documents ADD COLUMN ocr TEXT NOT NULL DEFAULT '{}'");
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
  const referenced = new Map(rows.map((row) => [row.id, new Set(readPageNames(row))]));
  for (const entry of root().list()) {
    if (!(entry instanceof Directory) || !documentId.test(entry.name)) continue;
    const pages = referenced.get(entry.name);
    if (!pages) {
      discard(entry);
      continue;
    }
    for (const child of entry.list()) {
      if (child instanceof File && pageName.test(child.name) && !pages.has(child.name)) discard(child);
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
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
    pages: readPageNames(row).map((name) => {
      const entry = ocr[name];
      const page = { name, uri: new File(folder(row.id), name).uri };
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

async function copyPages(target: Directory, batch: string, sources: string[]) {
  if (!sources.length) throw new Error('A document needs at least one page');
  const files = sources.map((_, index) => new File(target, `${batch}-${index + 1}.jpg`));
  try {
    for (const [index, source] of sources.entries()) {
      const destination = files[index]!;
      await new File(source).copy(destination);
      if (!destination.size) throw new Error('The image is empty');
    }
    return files;
  } catch (error) {
    files.forEach(discard);
    throw error;
  }
}

function toRow(id: string, title: string, names: string[], previousPages: StoredDocument['pages'] = []): RecordRow {
  const included = new Set(names);
  const texts = Object.fromEntries(previousPages.filter(({ name, text }) => included.has(name) && text !== undefined)
    .map(({ name, text, ocrEngine }) => [name, ocrEngine ? { text, engine: ocrEngine } : text]));
  return { id, title, pages: JSON.stringify(names), ocr: JSON.stringify(texts), updated_at: Date.now() };
}

async function update(db: SQLiteDatabase, row: RecordRow) {
  const document = storedDocument(row);
  const result = await db.runAsync(
    'UPDATE documents SET title = ?, pages = ?, ocr = ?, updated_at = ? WHERE id = ?',
    row.title, row.pages, row.ocr, row.updated_at, row.id,
  );
  if (!result.changes) throw new Error('Document was removed');
  return document;
}

export function listDocuments() {
  return withLibrary(async (db) => (
    await db.getAllAsync<RecordRow>('SELECT * FROM documents ORDER BY updated_at DESC, id')
  ).map(storedDocument));
}

export function saveNewDocument(input: string, sources: string[]) {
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

export function appendDocumentPages(id: string, sources: string[]) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const files = await copyPages(folder(id), await nextId(db), sources);
    try {
      return await update(db, toRow(id, document.title, [
        ...document.pages.map(({ name }) => name), ...files.map((file) => file.name),
      ], document.pages));
    } catch (error) {
      files.forEach(discard);
      throw error;
    }
  });
}

export function renameDocument(id: string, input: string) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const title = validatedTitle(input);
    if (title === document.title) return document;
    return update(db, toRow(id, title, document.pages.map(({ name }) => name), document.pages));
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
    return update(db, toRow(id, document.title, pages, document.pages));
  });
}

export function removeDocumentPage(id: string, name: string) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    const remaining = document.pages.filter((page) => page.name !== name);
    if (remaining.length === document.pages.length) return document;
    if (!remaining.length) throw new Error('A document needs at least one page');

    const updated = await update(db, toRow(id, document.title, remaining.map((page) => page.name), remaining));
    discard(new File(folder(id), name));
    return updated;
  });
}

export function saveDocumentPageText(id: string, name: string, text: string, ocrEngine?: OcrEngine) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    if (!document.pages.some((page) => page.name === name)) throw new Error('Page was removed');
    const pages = document.pages.map((page) => page.name === name ? { ...page, text: text.trim(), ocrEngine } : page);
    return update(db, toRow(id, document.title, pages.map((page) => page.name), pages));
  });
}

export function deleteDocument(id: string) {
  return withLibrary(async (db) => {
    const document = await requireDocument(db, id);
    await db.runAsync('DELETE FROM documents WHERE id = ?', id);
    discard(folder(document.id));
  });
}
