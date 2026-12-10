import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export const supportsDocumentText = Platform.OS === 'android' || Platform.OS === 'ios';

export async function recognizeDocumentText(uri: string) {
  const module = Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner';
  return requireNativeModule<{ recognizeDocumentText(uri: string): Promise<string> }>(module).recognizeDocumentText(uri);
}
