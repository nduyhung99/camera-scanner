import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export const supportsDocumentText = Platform.OS === 'android' || Platform.OS === 'ios';

export async function recognizeDocumentText(uri: string) {
  const module = Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner';
  return requireNativeModule<{ recognizeDocumentText(uri: string): Promise<string> }>(module).recognizeDocumentText(uri);
}

export function describeRecognitionError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code : '';
  if (code === 'ERR_OCR_IMAGE') return 'Không đọc được ảnh đã lưu (OCR-IMAGE).';
  if (code === 'ERR_OCR_ENGINE_LINKAGE') return 'Không tải được bộ nhận dạng trên thiết bị (OCR-LINKAGE).';
  const engineStatus = /^ERR_OCR_ENGINE_(\d+)$/.exec(code)?.[1];
  if (engineStatus === '14') return 'Bộ nhận dạng chưa sẵn sàng. Hãy thử lại (OCR-14).';
  if (engineStatus) return `Bộ nhận dạng không thể xử lý ảnh (OCR-${engineStatus}).`;
  return 'Không thể chạy bộ nhận dạng trên thiết bị (OCR-ENGINE).';
}
