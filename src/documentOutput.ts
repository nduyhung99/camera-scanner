import { requireNativeModule } from 'expo';

export type DocumentFilter = 'original' | 'enhanced' | 'monochrome';

type NativeDocumentOutput = {
  enhanceDocumentPhoto(uri: string, mode: Exclude<DocumentFilter, 'original'>): Promise<string>;
  createDocumentPdf(images: string[], name: string): Promise<string>;
  saveDocumentPdf(uri: string, name: string): Promise<boolean>;
};

function documentOutput() {
  return requireNativeModule<NativeDocumentOutput>('CameraDocumentScanner');
}

export async function enhanceDocumentPhoto(uri: string, mode: Exclude<DocumentFilter, 'original'>) {
  return documentOutput().enhanceDocumentPhoto(uri, mode);
}

export function createDocumentPdf(images: string[], name: string) {
  return documentOutput().createDocumentPdf(images, name);
}

export function saveDocumentPdf(uri: string, name: string) {
  return documentOutput().saveDocumentPdf(uri, name);
}

export function pdfFileName(input: string): string | undefined {
  const name = input.trim().replace(/\.pdf$/i, '').trim();
  if (!name || name.length > 96 || name === '.' || name === '..' ||
      /[<>:"/\\|?*]/.test(name) || Array.from(name).some(char => char.charCodeAt(0) < 32)) {
    return undefined;
  }
  return `${name}.pdf`;
}
