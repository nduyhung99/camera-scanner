import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export const supportsDocumentText = Platform.OS === 'android' || Platform.OS === 'ios';
export const supportsMlKitText = Platform.OS === 'android';

export type OcrEngine = 'ml-kit' | 'tesseract' | 'vision';
export type RecognitionResult = { text: string; engine: OcrEngine };

export const ocrEngineLabels: Record<OcrEngine, string> = {
  'ml-kit': 'Google ML Kit',
  tesseract: 'Tesseract (dự phòng)',
  vision: 'Apple Vision',
};

type NativeDocumentText = {
  recognizeDocumentText(uri: string): Promise<string>;
  recognizeDocumentTextOffline?(uri: string): Promise<string>;
};

export async function recognizeDocumentText(uri: string, mlKitOnly = false): Promise<RecognitionResult> {
  const module = Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner';
  let native: NativeDocumentText;
  try {
    native = requireNativeModule<NativeDocumentText>(module);
  } catch (error) {
    if (!supportsMlKitText) throw error;
    throw mlKitBridgeError(error);
  }
  try {
    const text = recognizedText(await native.recognizeDocumentText(uri));
    return { text, engine: supportsMlKitText ? 'ml-kit' : 'vision' };
  } catch (error) {
    if (!supportsMlKitText || errorCode(error) === 'ERR_OCR_IMAGE') throw error;
    if (mlKitOnly) {
      if (errorCode(error).startsWith('ERR_OCR_MLKIT_')) throw error;
      throw mlKitBridgeError(error);
    }
    if (!native.recognizeDocumentTextOffline) {
      throw Object.assign(new Error('Missing offline OCR module'), { code: 'ERR_OCR_BRIDGE' });
    }
    try {
      const text = recognizedText(await native.recognizeDocumentTextOffline(uri));
      return { text, engine: 'tesseract' };
    } catch (fallbackError) {
      if (errorCode(fallbackError).startsWith('ERR_OCR_')) throw fallbackError;
      throw Object.assign(new Error('Offline OCR failed'), { code: 'ERR_OCR_FALLBACK' });
    }
  }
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

export function describeRecognitionError(error: unknown) {
  const code = errorCode(error);
  if (code === 'ERR_OCR_IMAGE') return 'Không đọc được ảnh đã lưu (OCR-IMAGE).';
  if (code === 'ERR_OCR_BRIDGE') return 'Bản cài thiếu mô-đun OCR dự phòng (OCR-BRIDGE).';
  if (code === 'ERR_OCR_FALLBACK_LINKAGE') return 'Không tải được bộ nhận dạng dự phòng (OCR-FALLBACK-LINKAGE).';
  if (code === 'ERR_OCR_FALLBACK') return 'Cả hai bộ nhận dạng đều gặp lỗi (OCR-FALLBACK).';
  if (code === 'ERR_OCR_MLKIT_BRIDGE') return 'Không gọi được mô-đun Google ML Kit (OCR-MLKIT-BRIDGE).';
  if (code.startsWith('ERR_OCR_MLKIT_')) {
    const stage = code.includes('_INIT') ? 'khởi tạo bộ nhận dạng' : 'xử lý ảnh';
    const diagnostic = code.slice(4).replaceAll('_', '-');
    return `Google ML Kit không thể ${stage} (${diagnostic}).`;
  }
  if (code === 'ERR_OCR_ENGINE_LINKAGE') return 'Không tải được bộ nhận dạng trên thiết bị (OCR-LINKAGE).';
  const engineStatus = /^ERR_OCR_ENGINE_(\d+)$/.exec(code)?.[1];
  if (engineStatus === '14') return 'Bộ nhận dạng chưa sẵn sàng. Hãy thử lại (OCR-14).';
  if (engineStatus) return `Bộ nhận dạng không thể xử lý ảnh (OCR-${engineStatus}).`;
  return 'Không thể chạy bộ nhận dạng trên thiết bị (OCR-ENGINE).';
}
