import { File, FileMode, type FileHandle } from 'expo-file-system';

import type { DocumentFolder, StoredDocument } from './documentLibrary';
import type { OcrEngine } from './documentText';

type BackupPage = { size: number; baseSize?: number; text?: string; ocrEngine?: OcrEngine };
type BackupDocument = Omit<StoredDocument, 'id' | 'pages'> & { pages: BackupPage[] };
export type BackupManifest = { folders: DocumentFolder[]; documents: BackupDocument[] };

const magic = Uint8Array.of(67, 65, 77, 83, 67, 65, 78, 49); // CAMSCAN1
const chunkSize = 256 * 1024;
const maxManifestSize = 32 * 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function checksum(bytes: Uint8Array, crc = 0xffffffff) {
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
  return crc;
}

function uint32(value: number) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

export class InvalidLibraryBackup extends Error {}

async function readExact(handle: FileHandle, length: number) {
  const bytes = new Uint8Array(length);
  for (let offset = 0; offset < length;) {
    const chunk = await handle.readBytes(Math.min(chunkSize, length - offset));
    if (!chunk.length) throw new InvalidLibraryBackup('Truncated archive');
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function checkCrc(handle: FileHandle, crc: number) {
  const stored = new DataView((await readExact(handle, 4)).buffer).getUint32(0);
  if (stored !== ((crc ^ 0xffffffff) >>> 0)) throw new InvalidLibraryBackup('Archive checksum mismatch');
}

async function transfer(source: FileHandle, target: FileHandle, length: number) {
  let crc = 0xffffffff;
  for (let remaining = length; remaining > 0;) {
    const chunk = await source.readBytes(Math.min(remaining, chunkSize));
    if (!chunk.length) throw new InvalidLibraryBackup('Truncated image');
    await target.writeBytes(chunk);
    crc = checksum(chunk, crc);
    remaining -= chunk.length;
  }
  return crc;
}

function imageSize(uri: string) {
  const size = new File(uri).size;
  if (!validSize(size)) throw new Error('Cannot read a scanned image');
  return size;
}

export async function writeLibraryBackup(file: File, folders: DocumentFolder[], documents: StoredDocument[]) {
  const manifest: BackupManifest = {
    folders,
    documents: documents.map(({ title, updatedAt, folderId, tags, favorite, pages }) => ({
      title, updatedAt, folderId, tags, favorite,
      pages: pages.map(({ uri, baseUri, text, ocrEngine }) => ({
        size: imageSize(uri), baseSize: baseUri ? imageSize(baseUri) : undefined, text, ocrEngine,
      })),
    })),
  };
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  if (json.length > maxManifestSize) throw new Error('Backup metadata is too large');

  file.create();
  const target = file.open(FileMode.WriteOnly);
  try {
    await target.writeBytes(magic);
    await target.writeBytes(uint32(json.length));
    for (let offset = 0; offset < json.length; offset += chunkSize) {
      await target.writeBytes(json.subarray(offset, offset + chunkSize));
    }
    await target.writeBytes(uint32(checksum(json) ^ 0xffffffff));
    for (const [docIndex, doc] of documents.entries()) {
      for (const [pageIndex, page] of doc.pages.entries()) {
        const { size, baseSize } = manifest.documents[docIndex]!.pages[pageIndex]!;
        await writeImage(target, page.uri, size);
        if (page.baseUri && baseSize) await writeImage(target, page.baseUri, baseSize);
      }
    }
  } finally {
    target.close();
  }
}

async function writeImage(target: FileHandle, uri: string, size: number) {
  const source = new File(uri).open(FileMode.ReadOnly);
  try {
    const crc = await transfer(source, target, size);
    await target.writeBytes(uint32(crc ^ 0xffffffff));
  } finally {
    source.close();
  }
}

export async function readBackupManifest(source: FileHandle): Promise<BackupManifest> {
  const header = await readExact(source, magic.length);
  if (header.some((byte, index) => byte !== magic[index])) throw new InvalidLibraryBackup('Unrecognized backup version');
  const length = new DataView((await readExact(source, 4)).buffer).getUint32(0);
  if (length === 0 || length > maxManifestSize) throw new InvalidLibraryBackup('Invalid backup metadata length');
  const bytes = await readExact(source, length);
  await checkCrc(source, checksum(bytes));
  const manifest = decodeManifest(bytes);
  let expectedSize = magic.length + 8 + length;
  for (const document of manifest.documents) {
    for (const page of document.pages) {
      expectedSize += page.size + 4;
      if (page.baseSize) expectedSize += page.baseSize + 4;
      if (!Number.isSafeInteger(expectedSize)) throw new InvalidLibraryBackup('Invalid backup length');
    }
  }
  if (expectedSize !== source.size) throw new InvalidLibraryBackup('Archive length mismatch');
  return manifest;
}

export async function restoreBackupImage(source: FileHandle, targetFile: File, size: number) {
  targetFile.create();
  const target = targetFile.open(FileMode.WriteOnly);
  try {
    const crc = await transfer(source, target, size);
    await checkCrc(source, crc);
  } finally {
    target.close();
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validSize(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value > 0;
}

function validPage(value: unknown): value is BackupPage {
  return record(value) && validSize(value.size) && (value.baseSize === undefined || validSize(value.baseSize)) &&
    (value.text === undefined || typeof value.text === 'string') &&
    (value.ocrEngine === undefined || ['ml-kit', 'tesseract', 'vision'].some((engine) => engine === value.ocrEngine));
}

function validDocument(value: unknown): value is BackupDocument {
  return record(value) && typeof value.title === 'string' && typeof value.updatedAt === 'number' &&
    Number.isSafeInteger(value.updatedAt) && Math.abs(value.updatedAt) <= 8.64e15 &&
    (value.folderId === null || typeof value.folderId === 'string') && typeof value.favorite === 'boolean' &&
    Array.isArray(value.tags) && value.tags.every((tag) => typeof tag === 'string') &&
    Array.isArray(value.pages) && value.pages.length > 0 && value.pages.every(validPage);
}

function validFolder(value: unknown): value is DocumentFolder {
  return record(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

function decodeManifest(bytes: Uint8Array): BackupManifest {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new InvalidLibraryBackup('Unreadable backup metadata');
  }
  if (!record(data) || !Array.isArray(data.folders) || !data.folders.every(validFolder) ||
    !Array.isArray(data.documents) || !data.documents.every(validDocument)) {
    throw new InvalidLibraryBackup('Invalid backup metadata');
  }
  const ids = new Set(data.folders.map(({ id }) => id));
  if (ids.size !== data.folders.length || data.documents.some(({ folderId }) => folderId !== null && !ids.has(folderId))) {
    throw new InvalidLibraryBackup('Invalid folder reference');
  }
  return { folders: data.folders, documents: data.documents };
}
