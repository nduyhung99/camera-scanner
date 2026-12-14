import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { Translate } from './locale';

export const supportsDocumentText = Platform.OS === 'android' || Platform.OS === 'ios';
export const supportsMlKitText = Platform.OS === 'android';

export type OcrEngine = 'ml-kit' | 'tesseract' | 'vision';
export type OcrMode = 'auto' | 'ml-kit' | 'tesseract';
export type RecognitionResult = { text: string; engine: OcrEngine };

export const ocrEngineLabels: Record<OcrEngine, string> = {
  'ml-kit': 'Google ML Kit',
  tesseract: 'Tesseract',
  vision: 'Apple Vision',
};

type NativeDocumentText = {
  recognizeDocumentText(uri: string): Promise<string>;
  recognizeDocumentTextOffline?(uri: string): Promise<string>;
  recognizeDocumentLayout?(uri: string): Promise<string>;
  recognizeDocumentLayoutOffline?(uri: string): Promise<string>;
};

export function recognizeDocumentText(uri: string, mode: OcrMode = 'auto') {
  return recognize(uri, mode, 'text');
}

export async function recognizeDocumentLayout(uri: string, engine?: OcrEngine) {
  const { text: layout } = await recognize(uri, engine === 'tesseract' ? 'tesseract' : 'auto', 'layout');
  return layout;
}

async function recognize(uri: string, mode: OcrMode, kind: 'text' | 'layout'): Promise<RecognitionResult> {
  const module = Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner';
  let native: NativeDocumentText;
  try {
    native = requireNativeModule<NativeDocumentText>(module);
  } catch (error) {
    if (!supportsMlKitText) throw error;
    if (mode === 'tesseract') throw tesseractBridgeError(error);
    throw mlKitBridgeError(error);
  }
  if (supportsMlKitText && mode === 'tesseract') return recognizeTesseract(native, uri, kind);

  try {
    const method = kind === 'layout' ? 'recognizeDocumentLayout' : 'recognizeDocumentText';
    const text = recognizedText(await native[method]?.(uri));
    return { text, engine: supportsMlKitText ? 'ml-kit' : 'vision' };
  } catch (error) {
    if (!supportsMlKitText || errorCode(error) === 'ERR_OCR_IMAGE') throw error;
    if (mode === 'ml-kit') {
      if (errorCode(error).startsWith('ERR_OCR_MLKIT_')) throw error;
      throw mlKitBridgeError(error);
    }
    return recognizeTesseract(native, uri, kind);
  }
}

async function recognizeTesseract(native: NativeDocumentText, uri: string, kind: 'text' | 'layout'): Promise<RecognitionResult> {
  const method = kind === 'layout' ? 'recognizeDocumentLayoutOffline' : 'recognizeDocumentTextOffline';
  if (!native[method]) throw tesseractBridgeError();
  try {
    const text = recognizedText(await native[method](uri));
    return { text, engine: 'tesseract' };
  } catch (error) {
    if (errorCode(error).startsWith('ERR_OCR_')) throw error;
    throw Object.assign(new Error('Tesseract OCR failed', { cause: error }), { code: 'ERR_OCR_FALLBACK' });
  }
}

function tesseractBridgeError(cause?: unknown) {
  return Object.assign(new Error('Missing Tesseract OCR module', { cause }), { code: 'ERR_OCR_BRIDGE' });
}

function mlKitBridgeError(cause: unknown) {
  return Object.assign(new Error('ML Kit native call failed', { cause }), { code: 'ERR_OCR_MLKIT_BRIDGE' });
}

function recognizedText(value: unknown) {
  if (typeof value !== 'string') throw new Error('The OCR module returned an invalid response');
  return value.trim();
}

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code : '';
}

export function describeRecognitionError(error: unknown, t: Translate) {
  const code = errorCode(error);
  if (code === 'ERR_OCR_IMAGE') return t('Không đọc được ảnh đã lưu (OCR-IMAGE).');
  if (code === 'ERR_OCR_BRIDGE') return t('Không gọi được mô-đun Tesseract (OCR-BRIDGE).');
  if (code === 'ERR_OCR_FALLBACK_LINKAGE') return t('Không tải được Tesseract (OCR-FALLBACK-LINKAGE).');
  if (code === 'ERR_OCR_FALLBACK') return t('Tesseract không thể nhận dạng ảnh (OCR-FALLBACK).');
  if (code === 'ERR_OCR_MLKIT_BRIDGE') return t('Không gọi được mô-đun Google ML Kit (OCR-MLKIT-BRIDGE).');
  if (code.startsWith('ERR_OCR_MLKIT_')) {
    const stage = code.includes('_INIT') ? t('khởi tạo bộ nhận dạng') : t('xử lý ảnh');
    const diagnostic = code.slice(4).replaceAll('_', '-');
    return t('Google ML Kit không thể {0} ({1}).', stage, diagnostic);
  }
  if (code === 'ERR_OCR_ENGINE_LINKAGE') return t('Không tải được bộ nhận dạng trên thiết bị (OCR-LINKAGE).');
  const engineStatus = /^ERR_OCR_ENGINE_(\d+)$/.exec(code)?.[1];
  if (engineStatus === '14') return t('Bộ nhận dạng chưa sẵn sàng. Hãy thử lại (OCR-14).');
  if (engineStatus) return t('Bộ nhận dạng không thể xử lý ảnh (OCR-{0}).', engineStatus);
  return t('Không thể chạy bộ nhận dạng trên thiết bị (OCR-ENGINE).');
}
