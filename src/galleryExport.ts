import { Directory, File, Paths } from 'expo-file-system';
import { Asset } from 'expo-media-library';
import { Platform } from 'react-native';

import { saveDocumentJpeg } from './documentOutput';

const appName = 'Camera Scanner';

export function galleryFileName(documentName: string | undefined, page: number, date: Date) {
  const safeTitle = Array.from(documentName?.normalize('NFC') ?? '', (character) => {
    const code = character.charCodeAt(0);
    const invalid = /[<>:"/\\|?*]/.test(character) || code < 32 || (code >= 127 && code <= 159);
    return invalid ? ' ' : character;
  }).join('').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  const title = Array.from(safeTitle).slice(0, 42).join('').trimEnd();
  const prefix = title ? `${appName} - ${title}` : appName;
  const pad = (value: number, digits = 2) => String(value).padStart(digits, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`;
  return `${prefix} - ${day} ${time} - Trang ${page}.jpg`;
}

export async function saveGalleryJpeg(uri: string, name: string) {
  if (Platform.OS === 'android') {
    await saveDocumentJpeg(uri, name);
    return;
  }

  // Photos takes its filename from the local JPEG. Stage a named copy without re-encoding the scan.
  const directory = new Directory(Paths.cache, 'gallery-export');
  directory.create({ idempotent: true });
  const staged = new File(directory, name);
  try {
    await new File(uri).copy(staged, { overwrite: true });
    if (!staged.size) throw new Error('The scanned image is empty');
    await Asset.create(staged.uri);
  } finally {
    try {
      if (staged.exists) staged.delete();
    } catch {
      // Cached files can be removed by the OS if immediate cleanup fails.
    }
  }
}
