import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export const supportsDocumentText = Platform.OS === 'android' || Platform.OS === 'ios';

type NativeDocumentText = {
  recognizeDocumentText(uri: string): Promise<string>;
  recognizeDocumentTextOffline?(uri: string): Promise<string>;
};

export async function recognizeDocumentText(uri: string) {
  const module = Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner';
  const native = requireNativeModule<NativeDocumentText>(module);
  try {
    return recognizedText(await native.recognizeDocumentText(uri));
  } catch (error) {
    if (Platform.OS !== 'android' || errorCode(error) === 'ERR_OCR_IMAGE') throw error;
    if (!native.recognizeDocumentTextOffline) {
      throw Object.assign(new Error('Missing offline OCR module'), { code: 'ERR_OCR_BRIDGE' });
    }
    try {
      return recognizedText(await native.recognizeDocumentTextOffline(uri));
    } catch (fallbackError) {
      if (errorCode(fallbackError).startsWith('ERR_OCR_')) throw fallbackError;
      throw Object.assign(new Error('Offline OCR failed'), { code: 'ERR_OCR_FALLBACK' });
    }
  }
}

function recognizedText(value: unknown) {
  if (typeof value !== 'string') throw new Error('The OCR module returned an invalid response');
  return value;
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
  if (code === 'ERR_OCR_ENGINE_LINKAGE') return 'Không tải được bộ nhận dạng trên thiết bị (OCR-LINKAGE).';
  const engineStatus = /^ERR_OCR_ENGINE_(\d+)$/.exec(code)?.[1];
  if (engineStatus === '14') return 'Bộ nhận dạng chưa sẵn sàng. Hãy thử lại (OCR-14).';
  if (engineStatus) return `Bộ nhận dạng không thể xử lý ảnh (OCR-${engineStatus}).`;
  return 'Không thể chạy bộ nhận dạng trên thiết bị (OCR-ENGINE).';
}
