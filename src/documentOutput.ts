import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export type DocumentFilter = 'original' | 'enhanced' | 'boosted' | 'bright' | 'paper' | 'grayscale' | 'monochrome';
type FilteredDocument = Exclude<DocumentFilter, 'original'>;
export type FilterPreviews = Partial<Record<DocumentFilter, string>>;

type NativeDocumentOutput = {
  enhanceDocumentPhoto(uri: string, mode: FilteredDocument): Promise<string>;
  documentFilterPreviews(uri: string): Promise<FilterPreviews>;
  createDocumentPdf(images: string[], name: string): Promise<string>;
  createSearchableDocumentPdf(images: string[], name: string, layouts: string[]): Promise<string>;
  prepareDocumentJpeg(uri: string): Promise<string>;
  saveDocumentJpeg(uri: string, name: string): Promise<void>;
  saveDocumentPdf(uri: string, name: string): Promise<boolean>;
};

function documentOutput() {
  return requireNativeModule<NativeDocumentOutput>('CameraDocumentScanner');
}

function pdfOutput() {
  return Platform.OS === 'ios'
    ? requireNativeModule<Pick<NativeDocumentOutput, 'createDocumentPdf' | 'createSearchableDocumentPdf' | 'saveDocumentPdf'>>('CameraDocumentText')
    : documentOutput();
}

export async function enhanceDocumentPhoto(uri: string, mode: FilteredDocument) {
  return documentOutput().enhanceDocumentPhoto(uri, mode);
}

export async function documentFilterPreviews(uri: string) {
  return documentOutput().documentFilterPreviews(uri);
}

export function createDocumentPdf(images: string[], name: string, layouts?: string[]) {
  const native = pdfOutput();
  return layouts ? native.createSearchableDocumentPdf(images, name, layouts) : native.createDocumentPdf(images, name);
}

export function saveDocumentPdf(uri: string, name: string) {
  return pdfOutput().saveDocumentPdf(uri, name);
}

export async function prepareDocumentJpeg(uri: string) {
  return Platform.OS === 'android' ? documentOutput().prepareDocumentJpeg(uri) : uri;
}

export function saveDocumentJpeg(uri: string, name: string) {
  return documentOutput().saveDocumentJpeg(uri, name);
}

export function pdfFileName(input: string): string | undefined {
  const name = input.trim().replace(/\.pdf$/i, '').trim();
  if (!name || name.length > 96 || name === '.' || name === '..' ||
      /[<>:"/\\|?*]/.test(name) || Array.from(name).some(char => char.charCodeAt(0) < 32)) {
    return undefined;
  }
  return `${name}.pdf`;
}
